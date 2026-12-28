import fs from "node:fs";
import path from "node:path";
import express, { type Express, type Request, type Response } from "express";
import { DATA_DIR, PORT, REPO_ROOT } from "../config.js";
import { getDatabase, type DB } from "../db/index.js";
import * as repos from "../db/repos.js";
import { exportRun, runPipeline, type PipelineDeps } from "../pipeline/pipeline.js";
import { importProfileFromCv, resolveCvPath } from "../profile/cvImporter.js";
import { startScheduler, type SchedulerHandle } from "../scheduler/scheduler.js";
import { computeMarketStats, synthesizeMarketNarrative } from "../market/market.js";
import { closeAuth, ensureAuth, sessionFileValid } from "../auth/authManager.js";
import { APPLICATION_STATUSES, type ApplicationStatus, type Run, type RunTrigger } from "../types.js";

export interface ApiServer {
  app: Express;
  db: DB;
  port: number;
  listen(): Promise<number>;
  stop(): void;
  triggerRun(trigger: RunTrigger, opts?: { force?: boolean; urls?: string[]; limit?: number }): Promise<Run>;
  activeRunInfo(): { active: boolean; runId: number | null; log: string[] };
}

interface LoginState {
  waiting: boolean;
  loggedIn: boolean | null;
  message: string;
}

function asyncHandler(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: (e?: unknown) => void) => {
    fn(req, res).catch(next);
  };
}

export function createApiServer(options: { db?: DB; deps?: PipelineDeps; port?: number } = {}): ApiServer {
  const db = options.db ?? getDatabase();
  // Runs huérfanas de procesos muertos: interrumpidas (ver failOrphanedRuns).
  repos.failOrphanedRuns(db);
  const deps = options.deps;
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  const runLogs = new Map<number, string[]>();
  let activeRunId: number | null = null;
  let loginState: LoginState = { waiting: false, loggedIn: null, message: "" };
  let scheduler: SchedulerHandle | null = null;

  /** Log de una ejecución: archivo compartido (data/run-<id>.log) o memoria del proceso. */
  function readRunLog(runId: number): string[] {
    try {
      const file = path.join(DATA_DIR, `run-${runId}.log`);
      if (fs.existsSync(file)) {
        return fs
          .readFileSync(file, "utf8")
          .split("\n")
          .filter(Boolean)
          .slice(-200);
      }
    } catch {
      /* fallback a memoria */
    }
    return runLogs.get(runId) ?? [];
  }

  const logTo = (runId: number) => (message: string) => {
    const list = runLogs.get(runId) ?? [];
    list.push(message);
    runLogs.set(runId, list.slice(-200));
    console.log(`[run ${runId}] ${message}`);
  };

  function triggerRun(
    trigger: RunTrigger,
    opts: { force?: boolean; urls?: string[]; limit?: number } = {},
  ): Promise<Run> {
    let currentId: number | null = null;
    const settings = repos.loadSettings(db);
    return runPipeline({
      db,
      settings,
      trigger,
      force: opts.force,
      urls: opts.urls,
      limit: opts.limit,
      deps,
      onLog: (message) => {
        if (currentId != null) logTo(currentId)(message);
        else console.log(`[run] ${message}`);
      },
      onRunStart: (id) => {
        activeRunId = id;
        currentId = id;
        logTo(id)(`Ejecución iniciada (${trigger}).`);
      },
    }).then((outcome) => {
      activeRunId = null;
      return outcome.run;
    });
  }

  /* ------------------------------------------------------------- health */

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      db: "sqlite",
      llmBaseUrl: repos.loadSettings(db).llmBaseUrl,
      llmModel: repos.loadSettings(db).llmModel,
      runs: repos.listRuns(db, 1).length,
      jobs: repos.listJobs(db, { limit: 1 }).total,
    });
  });

  /* ----------------------------------------------------------- settings */

  app.get("/api/settings", (_req, res) => {
    res.json(repos.loadSettings(db));
  });

  app.put("/api/settings", (req, res) => {
    const next = repos.saveSettings(db, req.body ?? {});
    res.json(next);
  });

  /* ------------------------------------------------------ perfil desde CV */

  app.post(
    "/api/profile/import-cv",
    asyncHandler(async (req, res) => {
      const body = (req.body ?? {}) as { path?: string };
      const explicit = typeof body.path === "string" ? body.path.trim() : "";
      const result = await importProfileFromCv({
        db,
        cvFile: explicit ? resolveCvPath(explicit) : undefined,
      });
      res.json({ cvFile: result.cvFile, settings: result.settings });
    }),
  );

  /* --------------------------------------------------------------- jobs */

  app.get(
    "/api/jobs",
    asyncHandler(async (req, res) => {
      const q = req.query;
      const num = (v: unknown): number | undefined => {
        if (v == null || v === "") return undefined;
        const n = Number(v);
        return Number.isFinite(n) ? n : undefined;
      };
      const settings = repos.loadSettings(db);
      const filters = {
        q: typeof q.q === "string" ? q.q : undefined,
        minScore: num(q.minScore),
        maxScore: num(q.maxScore),
        minSalary: num(q.minSalary),
        tech: typeof q.tech === "string" ? q.tech : undefined,
        location: typeof q.location === "string" ? q.location : undefined,
        workMode: typeof q.workMode === "string" ? q.workMode : undefined,
        maxAgeDays: num(q.maxAgeDays),
        status:
          typeof q.status === "string" && ["active", "closed", "stale"].includes(q.status)
            ? (q.status as "active" | "closed" | "stale")
            : undefined,
        applicationStatus:
          typeof q.applicationStatus === "string"
            ? (q.applicationStatus as ApplicationStatus)
            : undefined,
        excludeApplicationStatuses:
          typeof q.excludeStatus === "string"
            ? q.excludeStatus
                .split(",")
                .map((s) => s.trim())
                .filter((s): s is ApplicationStatus => (APPLICATION_STATUSES as string[]).includes(s))
            : undefined,
        excludedCompanies: settings.excludedCompanies,
        sort: (typeof q.sort === "string" ? q.sort : "score") as "score" | "recent" | "salary" | "oldest",
        limit: num(q.limit),
        offset: num(q.offset),
      };
      const result = repos.listJobs(db, filters);
      res.json(result);
    }),
  );

  app.get(
    "/api/jobs/:id",
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const job = repos.getJobById(db, id);
      if (!job) {
        res.status(404).json({ error: "Oferta no encontrada" });
        return;
      }
      const analysis = repos.latestAnalysis(db, id);
      res.json({ job, analysis });
    }),
  );

  app.patch(
    "/api/jobs/:id",
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const job = repos.getJobById(db, id);
      if (!job) {
        res.status(404).json({ error: "Oferta no encontrada" });
        return;
      }
      const body = req.body ?? {};
      if (body.applicationStatus != null) {
        if (!APPLICATION_STATUSES.includes(body.applicationStatus as ApplicationStatus)) {
          res.status(400).json({ error: `applicationStatus inválido: ${body.applicationStatus}` });
          return;
        }
        repos.setApplicationStatus(db, id, body.applicationStatus as ApplicationStatus);
      }
      if (body.status != null && ["active", "closed", "stale"].includes(body.status)) {
        repos.setJobStatus(db, id, body.status as "active" | "closed" | "stale");
      }
      res.json({ job: repos.getJobById(db, id), analysis: repos.latestAnalysis(db, id) });
    }),
  );

  /* --------------------------------------------------------------- runs */

  app.post(
    "/api/runs",
    (req, res) => {
      const body = req.body ?? {};
      if (activeRunId != null) {
        res.status(409).json({ error: "Ya hay una ejecución en curso", runId: activeRunId });
        return;
      }
      res.json({ started: true, trigger: "manual" });
      void triggerRun("manual", {
        force: Boolean(body.force),
        urls: Array.isArray(body.urls) ? body.urls : undefined,
        limit: typeof body.limit === "number" ? body.limit : undefined,
      }).catch((error) => console.error("[run] error:", error));
    },
  );

  app.get("/api/runs", (_req, res) => {
    res.json(repos.listRuns(db, 20));
  });

  app.get("/api/runs/active", (_req, res) => {
    const running = repos.listRuns(db, 5).find((r) => r.status === "running");
    const runId = running?.id ?? activeRunId;
    res.json({
      active: running != null || activeRunId != null,
      runId: runId ?? null,
      log: runId != null ? readRunLog(runId) : [],
    });
  });

  app.get(
    "/api/runs/:id",
    asyncHandler(async (req, res) => {
      const run = repos.getRun(db, Number(req.params.id));
      if (!run) {
        res.status(404).json({ error: "Ejecución no encontrada" });
        return;
      }
      res.json({ run, log: readRunLog(run.id) });
    }),
  );

  app.get(
    "/api/runs/:id/export",
    asyncHandler(async (req, res) => {
      const format = req.query.format === "csv" ? "csv" : req.query.format === "json" ? "json" : "md";
      const file = exportRun(db, Number(req.params.id), format);
      res.type(file.contentType).attachment(file.filename).send(file.content);
    }),
  );

  /* -------------------------------------------------------------- market */

  app.get(
    "/api/market",
    asyncHandler(async (_req, res) => {
      const settings = repos.loadSettings(db);
      const stats = computeMarketStats(db, settings.profile);
      const snapshot = repos.latestMarketSnapshot(db);
      res.json({ stats, snapshot });
    }),
  );

  app.post(
    "/api/market/synthesize",
    asyncHandler(async (_req, res) => {
      const settings = repos.loadSettings(db);
      const stats = computeMarketStats(db, settings.profile);
      const narrative = await synthesizeMarketNarrative(settings, stats);
      repos.saveMarketSnapshot(db, stats, narrative);
      res.json({ narrative, stats });
    }),
  );

  /* --------------------------------------------------------------- auth */

  app.post("/api/login", (_req, res) => {
    if (loginState.waiting) {
      res.json(loginState);
      return;
    }
    loginState = { waiting: true, loggedIn: false, message: "Abriendo navegador en modo visible…" };
    res.json(loginState);
    ensureAuth({ headless: "never" })
      .then(async (session) => {
        loginState = { waiting: false, loggedIn: true, message: "Sesión activa y conservada." };
        await closeAuth(session);
      })
      .catch((error) => {
        loginState = { waiting: false, loggedIn: false, message: (error as Error).message };
      });
  });

  app.get("/api/auth/status", (_req, res) => {
    if (loginState.waiting || loginState.loggedIn !== null) {
      res.json(loginState);
      return;
    }
    res.json({
      waiting: false,
      loggedIn: sessionFileValid() ? true : null,
      message: sessionFileValid() ? "Sesión conservada en data/profile." : "",
    });
  });

  /* ------------------------------------------------------------- errores */

  app.use((err: unknown, _req: Request, res: Response, next: (e?: unknown) => void) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    console.error("[api] error:", message);
    res.status(500).json({ error: message });
  });

  /* ---------------------------------------------------- dashboard estático */

  const webDist = path.join(REPO_ROOT, "web", "dist");
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(webDist, "index.html"));
    });
  }

  let server: ReturnType<Express["listen"]> | null = null;

  const api: ApiServer = {
    app,
    db,
    port: options.port ?? PORT,
    listen(): Promise<number> {
      return new Promise((resolve) => {
        const srv = app.listen(api.port, () => {
          const address = srv.address();
          const port = typeof address === "object" && address ? address.port : api.port;
          resolve(port);
        });
        server = srv;
      });
    },
    stop(): void {
      scheduler?.stop();
      server?.close();
    },
    triggerRun,
    activeRunInfo() {
      const running = repos.listRuns(db, 5).find((r) => r.status === "running");
      const runId = running?.id ?? activeRunId;
      return {
        active: running != null || activeRunId != null,
        runId: runId ?? null,
        log: runId != null ? readRunLog(runId) : [],
      };
    },
  };

  // Scheduler configurable (inactivo por defecto: settings.schedulerEnabled = false).
  scheduler = startScheduler(db, (trigger) => triggerRun(trigger));

  return api;
}