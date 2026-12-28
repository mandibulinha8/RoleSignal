import { createApiServer } from "./api/server.js";
import { closeAuth, ensureAuth } from "./auth/authManager.js";
import { getDatabase } from "./db/index.js";
import * as repos from "./db/repos.js";
import { runPipeline } from "./pipeline/pipeline.js";
import { importProfileFromCv } from "./profile/cvImporter.js";
import { PORT } from "./config.js";
import { buildSummaryMd } from "./pipeline/pipeline.js";
import type { RunTrigger } from "./types.js";

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function positionalArgs(): string[] {
  return process.argv.slice(2).filter((a) => !a.startsWith("--"));
}

async function main(): Promise<void> {
  const cmd = process.argv[2] ?? "help";
  const db = getDatabase();

  if (cmd === "login") {
    console.log("Abriendo Chromium en modo visible. Completa el login manual…");
    const session = await ensureAuth({ headless: "never" });
    console.log("Sesión iniciada y conservada en data/profile.");
    await closeAuth(session);
    return;
  }

  if (cmd === "collect") {
    const settings = repos.loadSettings(db);
    const limitArg = process.argv.find((a) => a.startsWith("--limit="));
    const outcome = await runPipeline({
      db,
      settings,
      trigger: "manual",
      force: hasFlag("force"),
      limit: limitArg ? Number(limitArg.split("=")[1]) : undefined,
      urls: positionalArgs().filter((a) => a.includes("linkedin.com") || /^\d+$/.test(a)),
      onLog: (m) => console.log(m),
    });
    console.log("");
    console.log(outcome.run.summaryMd ?? "(sin resumen)");
    if (hasFlag("save-export")) {
      const { EXPORTS_DIR } = await import("./config.js");
      const fs = await import("node:fs");
      const path = await import("node:path");
      fs.mkdirSync(EXPORTS_DIR, { recursive: true });
      for (const format of ["md", "csv", "json"] as const) {
        const file = (await import("./pipeline/pipeline.js")).exportRun(db, outcome.run.id, format);
        fs.writeFileSync(path.join(EXPORTS_DIR, file.filename), file.content, "utf8");
      }
      console.log(`Exports guardados en ${EXPORTS_DIR}`);
    }
    return;
  }

  if (cmd === "import") {
    const urls = positionalArgs().slice(1);
    if (!urls.length) {
      console.error("Uso: npm run import -- <url-oferta> [más urls…]");
      process.exitCode = 1;
      return;
    }
    const settings = repos.loadSettings(db);
    const outcome = await runPipeline({
      db,
      settings,
      trigger: "import",
      force: hasFlag("force"),
      urls,
      onLog: (m) => console.log(m),
    });
    console.log("");
    console.log(outcome.run.summaryMd ?? "(sin resumen)");
    return;
  }

  if (cmd === "profile" || cmd === "cv") {
    const explicit = positionalArgs().slice(1)[0];
    const result = await importProfileFromCv({ db, cvFile: explicit });
    const name = result.cvFile.split(/[\\/]/).pop();
    console.log(`CV: ${result.cvFile}`);
    console.log("");
    console.log("PERFIL GUARDADO:");
    console.log(result.settings.profile);
    console.log("");
    console.log(`PUESTOS DE INTERÉS (${result.settings.positions.length}):`);
    for (const p of result.settings.positions) console.log(`  · ${p}`);
    console.log("");
    console.log("BÚSQUEDAS:");
    for (const q of result.settings.queries) {
      console.log(`  · ${q.name ?? q.keywords} → ${q.location}${q.remote ? " (remoto)" : ""}`);
    }
    console.log("");
    console.log("Siguiente paso: «npm run collect -- --force» para reanalizar las ofertas con el nuevo perfil.");
    return;
  }

  if (cmd === "serve") {
    const api = createApiServer();
    const port = await api.listen();
    console.log(`RoleSignal API en http://127.0.0.1:${port}`);
    console.log(`Dashboard: ${PORT === port ? "" : `http://127.0.0.1:${port}/`} (web/dist servido si existe)`);
    console.log("Ctrl+C para salir.");
    const shutdown = () => {
      api.stop();
      process.exit(0);
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
    return;
  }

  if (cmd === "summary" || cmd === "resumen") {
    const runs = repos.listRuns(db, 1);
    if (!runs.length) {
      console.log("Todavía no hay ejecuciones.");
      return;
    }
    const run = runs[0];
    console.log(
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
    );
    return;
  }

  void (cmd as RunTrigger);
  console.log(`
RoleSignal — Agentic Job Discovery

Uso:
  npm run login      Abre el navegador para el login manual de LinkedIn.
  npm run profile    Importa el CV de la carpeta cv/ y personaliza perfil, puestos y búsquedas.
                     (npm run profile -- cv/mi-cv.pdf para señalar un archivo concreto.)
  npm run collect    Ejecuta la recopilación (búsquedas + detalle + análisis LLM).
  npm run import -- <urls>   Importa ofertas concretas por URL.
  npm run serve      API + dashboard en modo producción.
  npm test           Tests automatizados.

Flags: --force (reanalizar todo), --save-export (guardar exports del run).
`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});