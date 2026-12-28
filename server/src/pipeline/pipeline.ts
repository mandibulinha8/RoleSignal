import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, randomThrottle } from "../config.js";
import { BlockedError, closeAuth, ensureAuth, type AuthSession } from "../auth/authManager.js";
import { collectListings, linkedinIdFromUrl, type SearchOptions } from "../collector/searchCollector.js";
import { extractJobDetail } from "../collector/detailCollector.js";
import { fetchExternalHints, type ExternalHints } from "../collector/externalCollector.js";
import { normalizeJob } from "../collector/normalizer.js";
import { analyzeJob, type AnalyzeResult } from "../llm/analyzer.js";
import { categoryFor, computeScore } from "../scoring/scorer.js";
import * as repos from "../db/repos.js";
import { getJobById, latestAnalysis } from "../db/repos.js";
import type { DB } from "../db/index.js";
import type { Listing, RawScrape, Run, RunSummary, RunTrigger, Settings } from "../types.js";

/* ------------------------------------------------- dependencias inyectables */

export interface PipelineDeps {
  auth(opts: { headless: Settings["headless"]; onWaiting?: (message: string) => void }): Promise<AuthSession>;
  search(
    page: AuthSession["page"],
    queries: Settings["queries"],
    opts: SearchOptions,
  ): Promise<{ listings: Listing[]; errors: string[] }>;
  detail(page: AuthSession["page"], linkedinId: string): Promise<RawScrape>;
  external(url: string): Promise<ExternalHints | null>;
  analyze(settings: Settings, job: Awaited<ReturnType<typeof getJobById>> & object): Promise<AnalyzeResult>;
  sleep(ms: number): Promise<void>;
  close(session: AuthSession): Promise<void>;
}

export function defaultDeps(): PipelineDeps {
  return {
    auth: (opts) => ensureAuth({ headless: opts.headless, onWaiting: opts.onWaiting }),
    search: (page, queries, opts) => collectListings(page, queries, opts),
    detail: (page, id) => extractJobDetail(page, id),
    external: (url) => fetchExternalHints(url),
    analyze: (settings, job) => analyzeJob(settings, job!),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    close: (session) => closeAuth(session),
  };
}

/* ------------------------------------------------------------- pipeline */

export interface PipelineOptions {
  db: DB;
  settings: Settings;
  trigger: RunTrigger;
  force?: boolean;
  /** URLs de oferta para importación manual (en lugar de búsquedas). */
  urls?: string[];
  limit?: number;
  deps?: PipelineDeps;
  onLog?: (message: string) => void;
  onRunStart?: (runId: number) => void;
}

export interface RunOutcome {
  run: Run;
  analyzedJobIds: number[];
  newJobIds: number[];
}

/** Orquesta: auth → búsqueda → detalle → normalización → enriquecimiento externo → LLM → persistencia → resumen. */
export async function runPipeline(options: PipelineOptions): Promise<RunOutcome> {
  const deps = options.deps ?? defaultDeps();
  const { db, settings } = options;
  const runId = repos.startRun(db, options.trigger, options.urls ? null : settings.queries);
  options.onRunStart?.(runId);
  const userLog = options.onLog ?? (() => undefined);
  const logFile = path.join(DATA_DIR, `run-${runId}.log`);
  const log = (message: string): void => {
    userLog(message);
    try {
      fs.appendFileSync(logFile, `${message}\n`);
    } catch {
      /* log best-effort */
    }
  };

  let discovered = 0;
  let newJobs = 0;
  let analyzed = 0;
  const errors: string[] = [];
  const analyzedJobIds: number[] = [];
  const newJobIds: number[] = [];
  const technologiesBefore = repos.technologyHistory(db, new Date().toISOString());

  let session: AuthSession | null = null;
  const startedAt = new Date().toISOString();
  try {
    log("Preparando sesión de LinkedIn…");
    session = await deps.auth({ headless: settings.headless, onWaiting: log });
    const page = session.page;

    let listings: Listing[];
    if (options.urls?.length) {
      listings = [];
      for (const url of options.urls) {
        const id = linkedinIdFromUrl(url);
        if (id) listings.push({ linkedinId: id, url: `https://www.linkedin.com/jobs/view/${id}/` });
        else errors.push(`URL no reconocida como oferta de LinkedIn: ${url}`);
      }
    } else {
      const search = await deps.search(page, settings.queries, {
        maxTotal: options.limit ?? settings.maxJobsPerRun,
        throttleMin: settings.throttleMsMin,
        throttleMax: settings.throttleMsMax,
        onQuery: (name) => log(`Buscando: ${name}`),
      });
      listings = search.listings;
      errors.push(...search.errors);
    }
    discovered = listings.length;
    log(`Ofertas descubiertas: ${discovered}`);

    for (let i = 0; i < listings.length; i++) {
      const listing = listings[i];
      log(`(${i + 1}/${discovered}) ${listing.title ?? `oferta ${listing.linkedinId}`}`);
      let raw: RawScrape;
      try {
        raw = await deps.detail(page, listing.linkedinId);
      } catch (error) {
        if (error instanceof BlockedError) throw error;
        errors.push(`Detalle ${listing.linkedinId}: ${(error as Error).message}`);
        continue;
      }

      const normalized = normalizeJob(raw);

      // Enriquecimiento desde la página externa de contratación si faltan datos clave.
      if (normalized.externalUrl && normalized.salary.min == null && normalized.salary.max == null) {
        const hints = await deps.external(normalized.externalUrl);
        if (hints) {
          if (hints.salaryMin != null || hints.salaryMax != null) {
            normalized.salary = {
              min: hints.salaryMin ?? normalized.salary.min,
              max: hints.salaryMax ?? normalized.salary.max,
              currency: hints.salaryCurrency ?? normalized.salary.currency,
              period: hints.salaryPeriod ?? normalized.salary.period,
            };
          }
          if (normalized.title.startsWith("Oferta ") && hints.title) normalized.title = hints.title;
        }
      }

      const upsert = repos.upsertJob(db, {
        linkedinId: normalized.linkedinId,
        canonicalUrl: normalized.canonicalUrl,
        externalUrl: normalized.externalUrl,
        title: normalized.title,
        companyName: normalized.companyName,
        location: normalized.location,
        workMode: normalized.workMode,
        postedDate: normalized.postedDate,
        postedText: normalized.postedText,
        description: normalized.description,
        responsibilities: normalized.responsibilities,
        mustHave: normalized.mustHave,
        niceToHave: normalized.niceToHave,
        technologies: normalized.technologies,
        yearsExperience: normalized.yearsExperience,
        languages: normalized.languages,
        contractType: normalized.contractType,
        salaryMin: normalized.salary.min,
        salaryMax: normalized.salary.max,
        salaryCurrency: normalized.salary.currency,
        salaryPeriod: normalized.salary.period,
        benefits: normalized.benefits,
        geoConstraints: normalized.geoConstraints,
        easyApply: normalized.easyApply,
        closed: normalized.closed,
        contentHash: normalized.contentHash,
      });
      const job = upsert.job;
      if (upsert.isNew) newJobs++;
      if (upsert.isNew) newJobIds.push(job.id);

      const needsAnalysis = options.force || upsert.isNew || upsert.changed || !job.analyzedAt;
      if (needsAnalysis) {
        try {
          const { parsed, model } = await deps.analyze(settings, job);
          const score = computeScore(parsed.subscores, settings.weights);
          const category = categoryFor(score);
          repos.saveAnalysis(db, job.id, {
            score,
            category,
            subscores: parsed.subscores,
            weights: settings.weights,
            summary: parsed.summary,
            whatTheySeek: parsed.whatTheySeek,
            whatTheyOffer: parsed.whatTheyOffer,
            technologies: parsed.technologies,
            meets: parsed.meets,
            gaps: parsed.gaps,
            unknowns: parsed.unknowns,
            discardReasons: parsed.discardReasons,
            growth: parsed.growth,
            aiPresence: parsed.aiPresence,
            recommendation: parsed.recommendation,
            justification: parsed.justification,
            model,
          });
          repos.setAnalysisMeta(db, job.id, job.contentHash, new Date().toISOString());
          analyzed++;
          analyzedJobIds.push(job.id);
          log(`  → ${job.title}: ${score}/100 (${category})`);
        } catch (error) {
          errors.push(`Análisis de ${job.linkedinId}: ${(error as Error).message}`);
        }
      } else {
        log(`  → ya analizada, contenido sin cambios`);
      }

      if (i < listings.length - 1) {
        await deps.sleep(randomThrottle(settings.throttleMsMin, settings.throttleMsMax));
      }
    }

    const stale = repos.markStale(db, settings.staleDays);
    if (stale > 0) log(`${stale} oferta(s) marcadas sin actualizar por antigüedad.`);

    const summary = buildSummary(db, analyzedJobIds, newJobIds, technologiesBefore, errors);
    const summaryMd = buildSummaryMd(
      {
        id: runId,
        startedAt: startedAt,
        finishedAt: new Date().toISOString(),
        status: "completed",
        trigger: options.trigger,
        discovered,
        newJobs,
        analyzed,
      },
      summary,
    );
    repos.finishRun(db, runId, {
      status: "completed",
      discovered,
      newJobs,
      analyzed,
      errors,
      summary,
      summaryMd,
    });
    log(`Ejecución completada: ${discovered} descubiertas, ${newJobs} nuevas, ${analyzed} analizadas.`);
  } catch (error) {
    const blocked = error instanceof BlockedError;
    errors.push(error instanceof Error ? error.message : String(error));
    log(blocked ? `Bloqueado por LinkedIn: ${errors[errors.length - 1]}` : `Ejecución fallida: ${errors[errors.length - 1]}`);
    if (session) await captureScreenshotSafe(session);
    const summary = buildSummary(db, analyzedJobIds, newJobIds, technologiesBefore, errors);
    const summaryMd = buildSummaryMd(
      {
        id: runId,
        startedAt,
        finishedAt: new Date().toISOString(),
        status: blocked ? "blocked" : "failed",
        trigger: options.trigger,
        discovered,
        newJobs,
        analyzed,
      },
      summary,
    );
    repos.finishRun(db, runId, {
      status: blocked ? "blocked" : "failed",
      discovered,
      newJobs,
      analyzed,
      errors,
      summary,
      summaryMd,
    });
  } finally {
    if (session) await deps.close(session).catch(() => undefined);
  }

  return { run: repos.getRun(db, runId)!, analyzedJobIds, newJobIds };
}

async function captureScreenshotSafe(session: AuthSession): Promise<void> {
  const { captureBlocked } = await import("../auth/authManager.js");
  await captureBlocked(session.page, "run");
}

/* --------------------------------------------------------------- resumen */

function buildSummary(
  db: DB,
  analyzedJobIds: number[],
  newJobIds: number[],
  technologiesBefore: Set<string>,
  errors: string[],
): RunSummary {
  const opportunities = analyzedJobIds
    .map((jobId) => {
      const job = getJobById(db, jobId);
      const analysis = latestAnalysis(db, jobId);
      if (!job || !analysis) return null;
      return {
        jobId,
        title: job.title,
        company: job.companyName,
        score: analysis.score,
        category: analysis.category,
      };
    })
    .filter((o): o is NonNullable<typeof o> => o !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const topSalaries = analyzedJobIds
    .map((jobId) => getJobById(db, jobId))
    .filter((j): j is NonNullable<typeof j> => j != null && (j.salaryMax != null || j.salaryMin != null))
    .sort((a, b) => (b.salaryMax ?? b.salaryMin ?? 0) - (a.salaryMax ?? a.salaryMin ?? 0))
    .slice(0, 5)
    .map((j) => ({
      jobId: j.id,
      title: j.title,
      company: j.companyName,
      min: j.salaryMin,
      max: j.salaryMax,
      currency: j.salaryCurrency,
      period: j.salaryPeriod,
    }));

  const trends = new Set<string>();
  for (const jobId of newJobIds) {
    const job = getJobById(db, jobId);
    if (!job) continue;
    for (const tech of job.technologies) {
      if (!technologiesBefore.has(tech)) trends.add(tech);
    }
  }

  return { topOpportunities: opportunities, topSalaries, newTrends: [...trends].slice(0, 12), errors };
}

export interface SummaryMeta {
  id: number;
  startedAt: string;
  finishedAt: string | null;
  status: string;
  trigger: string;
  discovered: number;
  newJobs: number;
  analyzed: number;
}

export function buildSummaryMd(meta: SummaryMeta, summary: RunSummary): string {
  const run = meta;
  const lines: string[] = [];
  lines.push(`# Resumen de ejecución #${run.id}`);
  lines.push("");
  lines.push(`- Inicio: ${run.startedAt}`);
  lines.push(`- Fin: ${run.finishedAt ?? "—"}`);
  lines.push(`- Estado: ${run.status}`);
  lines.push(`- Disparador: ${run.trigger}`);
  lines.push(`- Ofertas descubiertas: ${run.discovered}`);
  lines.push(`- Ofertas nuevas: ${run.newJobs}`);
  lines.push(`- Ofertas analizadas: ${run.analyzed}`);
  lines.push("");
  lines.push("## Mejores oportunidades");
  if (summary.topOpportunities.length) {
    for (const o of summary.topOpportunities) {
      lines.push(`- ${o.score}/100 (${o.category}) · ${o.title} — ${o.company ?? "empresa desconocida"} · [oferta](${o.jobId})`);
    }
  } else {
    lines.push("- (ninguna)");
  }
  lines.push("");
  lines.push("## Salarios publicados más interesantes");
  if (summary.topSalaries.length) {
    for (const s of summary.topSalaries) {
      const range =
        s.min != null && s.max != null
          ? `${s.currency ?? ""} ${s.min} – ${s.max}`
          : s.min != null
            ? `${s.currency ?? ""} ${s.min}+`
            : `${s.currency ?? ""} ${s.max}`;
      lines.push(`- ${range} · ${s.title} — ${s.company ?? "empresa desconocida"}`);
    }
  } else {
    lines.push("- (ninguna)");
  }
  lines.push("");
  lines.push("## Nuevas tendencias detectadas");
  lines.push(summary.newTrends.length ? summary.newTrends.map((t) => `- ${t}`).join("\n") : "- (ninguna)");
  lines.push("");
  lines.push("## Errores encontrados");
  lines.push(summary.errors.length ? summary.errors.map((e) => `- ${e}`).join("\n") : "- (ninguno)");
  return lines.join("\n");
}

/* -------------------------------------------------------------- exportación */

export function exportRun(
  db: DB,
  runId: number,
  format: "md" | "csv" | "json",
): { filename: string; contentType: string; content: string } {
  const run = repos.getRun(db, runId);
  if (!run) throw new Error(`Run ${runId} no encontrado`);

  if (format === "json") {
    return {
      filename: `run-${runId}.json`,
      contentType: "application/json; charset=utf-8",
      content: JSON.stringify({ run, summary: run.summary }, null, 2),
    };
  }

  if (format === "md") {
    return {
      filename: `run-${runId}.md`,
      contentType: "text/markdown; charset=utf-8",
      content:
        run.summaryMd ??
        buildSummaryMd(
          {
            id: run.id,
            startedAt: run.startedAt,
            finishedAt: run.finishedAt,
            status: run.status,
            trigger: run.trigger,
            discovered: run.discovered,
            newJobs: run.newJobs,
            analyzed: run.analyzed,
          },
          run.summary ?? { topOpportunities: [], topSalaries: [], newTrends: [], errors: run.errors },
        ),
    };
  }

  // CSV: ofertas analizadas en la ejecución (o todas, ordenadas por score, si no hubo análisis).
  const jobsForCsv =
    run.analyzed > 0 ? allAnalyzedJobs(db, run) : repos.listJobs(db, { sort: "score", limit: 200 }).jobs;
  const header = [
    "job_id",
    "title",
    "company",
    "score",
    "category",
    "salary_min",
    "salary_max",
    "currency",
    "period",
    "work_mode",
    "location",
    "status",
    "application_status",
    "url",
  ];
  const rows = [header.join(",")];
  for (const job of jobsForCsv) {
    const analysis = latestAnalysis(db, job.id);
    const esc = (v: unknown): string => {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    rows.push(
      [
        job.id,
        job.title,
        job.companyName,
        analysis?.score ?? "",
        analysis?.category ?? "",
        job.salaryMin,
        job.salaryMax,
        job.salaryCurrency,
        job.salaryPeriod,
        job.workMode,
        job.location,
        job.status,
        job.applicationStatus,
        job.canonicalUrl,
      ]
        .map(esc)
        .join(","),
    );
  }
  return {
    filename: `run-${runId}.csv`,
    contentType: "text/csv; charset=utf-8",
    content: rows.join("\n"),
  };
}

function allAnalyzedJobs(db: DB, run: Run): ReturnType<typeof repos.listJobs>["jobs"] {
  return repos.listJobs(db, { sort: "score", limit: 500 }).jobs.filter((j) => {
    const analysis = latestAnalysis(db, j.id);
    return analysis != null && analysis.createdAt >= run.startedAt;
  });
}