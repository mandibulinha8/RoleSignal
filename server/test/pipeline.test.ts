import { describe, expect, it } from "vitest";
import { openDatabase } from "../src/db/index.js";
import { DEFAULT_SETTINGS, listJobs, loadSettings } from "../src/db/repos.js";
import { runPipeline, type PipelineDeps } from "../src/pipeline/pipeline.js";
import { BlockedError } from "../src/auth/authManager.js";
import { makeAnalysis, makeRaw } from "./fixtures.js";
import type { AnalysisParsed } from "../src/llm/schemas.js";
import type { Listing, RawScrape } from "../src/types.js";

interface FakeOptions {
  listings?: Listing[];
  scraps?: RawScrape[];
  analysis?: AnalysisParsed;
  analyzeCalls?: number;
  blockOn?: number;
}

function fakeDeps(options: FakeOptions = {}): PipelineDeps {
  const listings = options.listings ?? [
    { linkedinId: "4001", url: "https://www.linkedin.com/jobs/view/4001/", title: "Senior QA Automation Engineer" },
  ];
  const scraps = options.scraps ?? [makeRaw()];
  const analysis = options.analysis ?? makeAnalysis();
  let analyzeCount = 0;
  let detailCount = 0;
  return {
    auth: async () => ({ context: {} as never, page: {} as never, headless: false }),
    search: async () => ({ listings, errors: [] }),
    detail: async (_page, id) => {
      detailCount++;
      if (options.blockOn != null && detailCount === options.blockOn) throw new BlockedError("captcha");
      const scrape = scraps.find((s) => s.linkedinId === id) ?? scraps[0];
      return { ...scrape, linkedinId: id };
    },
    external: async () => null,
    analyze: async () => {
      analyzeCount++;
      options.analyzeCalls = analyzeCount;
      return { parsed: analysis, model: "test-model" };
    },
    sleep: async () => undefined,
    close: async () => undefined,
  };
}

const settings = () => ({ ...loadSettings(openDatabase(":memory:")), ...DEFAULT_SETTINGS });

describe("runPipeline", () => {
  it("ejecuta descubrimiento → extracción → análisis → persistencia", async () => {
    const db = openDatabase(":memory:");
    const outcome = await runPipeline({
      db,
      settings: settings(),
      trigger: "manual",
      deps: fakeDeps(),
    });
    expect(outcome.run.status).toBe("completed");
    expect(outcome.run.discovered).toBe(1);
    expect(outcome.run.newJobs).toBe(1);
    expect(outcome.run.analyzed).toBe(1);
    const jobs = listJobs(db);
    expect(jobs.total).toBe(1);
    expect(jobs.jobs[0].score).toBeGreaterThan(0);
    expect(jobs.jobs[0].category).toBeTruthy();
    expect(outcome.run.summary?.topOpportunities.length).toBe(1);
  });

  it("no reanaliza una oferta sin cambios en la segunda ejecución", async () => {
    const db = openDatabase(":memory:");
    const deps = fakeDeps();
    await runPipeline({ db, settings: settings(), trigger: "manual", deps });
    const second = await runPipeline({ db, settings: settings(), trigger: "manual", deps });
    expect(second.run.newJobs).toBe(0);
    expect(second.run.analyzed).toBe(0);
  });

  it("reanaliza con --force", async () => {
    const db = openDatabase(":memory:");
    const deps = fakeDeps();
    await runPipeline({ db, settings: settings(), trigger: "manual", deps });
    const forced = await runPipeline({ db, settings: settings(), trigger: "manual", deps, force: true });
    expect(forced.run.analyzed).toBe(1);
  });

  it("reanaliza cuando el contenido cambia", async () => {
    const db = openDatabase(":memory:");
    const deps = fakeDeps({ scraps: [makeRaw()] });
    await runPipeline({ db, settings: settings(), trigger: "manual", deps });
    const changed = fakeDeps({ scraps: [makeRaw({ description: "Descripción nueva y distinta del puesto." })] });
    const second = await runPipeline({ db, settings: settings(), trigger: "manual", deps: changed });
    expect(second.run.analyzed).toBe(1);
  });

  it("se detiene con estado blocked cuando LinkedIn presenta antibot", async () => {
    const db = openDatabase(":memory:");
    const deps = fakeDeps({
      listings: [
        { linkedinId: "4001", url: "u" },
        { linkedinId: "4002", url: "u2" },
      ],
      scraps: [makeRaw(), makeRaw({ linkedinId: "4002", url: "https://www.linkedin.com/jobs/view/4002/" })],
      blockOn: 2,
    });
    const outcome = await runPipeline({ db, settings: settings(), trigger: "manual", deps });
    expect(outcome.run.status).toBe("blocked");
    expect(outcome.run.newJobs).toBe(1); // la primera sí se completó
  });

  it("importación manual por URL sin búsquedas", async () => {
    const db = openDatabase(":memory:");
    let searchCalled = false;
    const deps = fakeDeps();
    const originalSearch = deps.search;
    deps.search = async (...args) => {
      searchCalled = true;
      return originalSearch(...args);
    };
    const outcome = await runPipeline({
      db,
      settings: settings(),
      trigger: "import",
      urls: ["https://es.linkedin.com/jobs/view/4001/?trk=abc"],
      deps,
    });
    expect(searchCalled).toBe(false);
    expect(outcome.run.discovered).toBe(1);
    expect(listJobs(db).total).toBe(1);
  });

  it("genera resumen Markdown exportable", async () => {
    const db = openDatabase(":memory:");
    const outcome = await runPipeline({ db, settings: settings(), trigger: "manual", deps: fakeDeps() });
    const md = outcome.run.summaryMd ?? "";
    expect(md).toContain("# Resumen de ejecución");
    expect(md).toContain("Mejores oportunidades");
  });
});