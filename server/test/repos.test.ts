import { describe, expect, it } from "vitest";
import { openDatabase, run as dbRun, type DB } from "../src/db/index.js";
import {
  DEFAULT_SETTINGS,
  failOrphanedRuns,
  latestAnalysis,
  loadSettings,
  listJobs,
  listRuns,
  markStale,
  saveAnalysis,
  saveSettings,
  setApplicationStatus,
  startRun,
  upsertJob,
} from "../src/db/repos.js";
import { normalizeJob } from "../src/collector/normalizer.js";
import { makeRaw } from "./fixtures.js";

function seedJob(db: DB, overrides: Parameters<typeof makeRaw>[0] = {}, linkedinId?: string) {
  const raw = makeRaw({ linkedinId: linkedinId ?? "4001", ...overrides });
  const normalized = normalizeJob(raw);
  return upsertJob(db, {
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
}

describe("upsertJob y duplicados", () => {
  it("inserta una oferta nueva", () => {
    const db = openDatabase(":memory:");
    const first = seedJob(db);
    expect(first.isNew).toBe(true);
    expect(first.changed).toBe(true);
    expect(first.job.id).toBeGreaterThan(0);
  });

  it("no marca cambio si el contenido es idéntico", () => {
    const db = openDatabase(":memory:");
    seedJob(db);
    const second = seedJob(db);
    expect(second.isNew).toBe(false);
    expect(second.changed).toBe(false);
    expect(second.job.id).toBe(1);
  });

  it("marca changed cuando cambia el contenido", () => {
    const db = openDatabase(":memory:");
    seedJob(db);
    const second = seedJob(db, { salaryText: "€90.000 - €110.000 al año" });
    expect(second.isNew).toBe(false);
    expect(second.changed).toBe(true);
    expect(second.job.salaryMin).toBe(90000);
  });

  it("detecta oferta republicada (mismo puesto/empresa/ubicación, otro id)", () => {
    const db = openDatabase(":memory:");
    const first = seedJob(db, {}, "4001");
    const republished = seedJob(db, {}, "4999");
    expect(republished.isNew).toBe(true);
    expect(republished.job.republishedFrom).toBe(first.job.id);
    const old = listJobs(db, { status: "closed" }).jobs;
    expect(old.some((j) => j.id === first.job.id)).toBe(true);
  });

  it("respeta empresas excluidas en el listado", () => {
    const db = openDatabase(":memory:");
    seedJob(db, { company: "Empresa A" });
    seedJob(db, { company: "Empresa A", linkedinId: "4002" });
    const all = listJobs(db);
    expect(all.total).toBe(2);
    const filtered = listJobs(db, { excludedCompanies: ["Empresa A"] });
    expect(filtered.total).toBe(0);
  });
});

describe("listJobs filtros", () => {
  it("filtra por score y modalidad", () => {
    const db = openDatabase(":memory:");
    const a = seedJob(db);
    const b = seedJob(db, { location: "Madrid, presencial" }, "4002");
    saveAnalysis(db, a.job.id, {
      score: 88,
      category: "Muy recomendable",
      subscores: { technical: 90, location: 90, salary: 70, experience: 80, ai: 60 },
      weights: DEFAULT_SETTINGS.weights,
      summary: "s",
      whatTheySeek: "s",
      whatTheyOffer: "s",
      technologies: [],
      meets: [],
      gaps: [],
      unknowns: [],
      discardReasons: [],
      growth: "",
      aiPresence: "media",
      recommendation: "aplicar",
      justification: "j",
      model: "test",
    });
    void b;
    const withScore = listJobs(db, { minScore: 80 });
    expect(withScore.total).toBe(1);
    expect(withScore.jobs[0].score).toBe(88);
    const remote = listJobs(db, { workMode: "remote" });
    expect(remote.total).toBe(1);
    const onsite = listJobs(db, { workMode: "on_site" });
    expect(onsite.total).toBe(1);
  });

  it("excluye estados de aplicación (ocultar descartadas)", () => {
    const db = openDatabase(":memory:");
    const a = seedJob(db, {}, "4001");
    const b = seedJob(db, {}, "4002");
    setApplicationStatus(db, b.job.id, "descartada");
    const all = listJobs(db);
    expect(all.total).toBe(2);
    const hidden = listJobs(db, { excludeApplicationStatuses: ["descartada"] });
    expect(hidden.total).toBe(1);
    expect(hidden.jobs[0].id).toBe(a.job.id);
    const both = listJobs(db, { excludeApplicationStatuses: ["descartada", "guardada"] });
    expect(both.total).toBe(1);
  });

  it("ordena por score descendente", () => {
    const db = openDatabase(":memory:");
    const a = seedJob(db);
    const b = seedJob(db, {}, "4002");
    saveAnalysis(db, b.job.id, {
      score: 95,
      category: "Excelente oportunidad",
      subscores: { technical: 95, location: 95, salary: 95, experience: 95, ai: 95 },
      weights: DEFAULT_SETTINGS.weights,
      summary: "s",
      whatTheySeek: "s",
      whatTheyOffer: "s",
      technologies: [],
      meets: [],
      gaps: [],
      unknowns: [],
      discardReasons: [],
      growth: "",
      aiPresence: "alta",
      recommendation: "aplicar",
      justification: "j",
      model: "test",
    });
    saveAnalysis(db, a.job.id, {
      score: 40,
      category: "Compatibilidad limitada",
      subscores: { technical: 40, location: 40, salary: 40, experience: 40, ai: 40 },
      weights: DEFAULT_SETTINGS.weights,
      summary: "s",
      whatTheySeek: "s",
      whatTheyOffer: "s",
      technologies: [],
      meets: [],
      gaps: [],
      unknowns: [],
      discardReasons: [],
      growth: "",
      aiPresence: "baja",
      recommendation: "valorar",
      justification: "j",
      model: "test",
    });
    const ordered = listJobs(db, { sort: "score" }).jobs;
    expect(ordered[0].score).toBe(95);
    expect(ordered[1].score).toBe(40);
  });
});

describe("estado de candidatura", () => {
  it("cambia application_status", () => {
    const db = openDatabase(":memory:");
    const { job } = seedJob(db);
    expect(setApplicationStatus(db, job.id, "guardada")).toBe(true);
    const updated = listJobs(db, { applicationStatus: "guardada" });
    expect(updated.jobs[0].applicationStatus).toBe("guardada");
  });
});

describe("stale sweep", () => {
  it("marca como stale las ofertas activas sin ver hace demasiado", () => {
    const db = openDatabase(":memory:");
    seedJob(db);
    // Retrocede last_seen_at manualmente.
    dbRun(db, "UPDATE jobs SET last_seen_at = ? WHERE id = 1", new Date(Date.now() - 40 * 86400_000).toISOString());
    expect(markStale(db, 21)).toBe(1);
    expect(listJobs(db, { status: "stale" }).total).toBe(1);
  });
});

describe("settings", () => {
  it("carga valores por defecto", () => {
    const db = openDatabase(":memory:");
    const settings = loadSettings(db);
    expect(settings.weights).toEqual(DEFAULT_SETTINGS.weights);
    expect(settings.queries.length).toBeGreaterThan(0);
  });

  it("guarda y fusiona parches", () => {
    const db = openDatabase(":memory:");
    const next = saveSettings(db, { maxJobsPerRun: 10, weights: { ...DEFAULT_SETTINGS.weights, ai: 40 } });
    expect(next.maxJobsPerRun).toBe(10);
    expect(next.weights.ai).toBe(40);
    expect(next.weights.technical).toBe(30);
    const reloaded = loadSettings(db);
    expect(reloaded.maxJobsPerRun).toBe(10);
    expect(reloaded.weights.ai).toBe(40);
  });
});

describe("analyses", () => {
  it("guarda y recupera el último análisis", () => {
    const db = openDatabase(":memory:");
    const { job } = seedJob(db);
    saveAnalysis(db, job.id, {
      score: 77,
      category: "Muy recomendable",
      subscores: { technical: 80, location: 80, salary: 60, experience: 80, ai: 70 },
      weights: DEFAULT_SETTINGS.weights,
      summary: "resumen",
      whatTheySeek: "seek",
      whatTheyOffer: "offer",
      technologies: ["Playwright"],
      meets: ["Playwright"],
      gaps: ["Kubernetes"],
      unknowns: [],
      discardReasons: [],
      growth: "lead",
      aiPresence: "media",
      recommendation: "aplicar",
      justification: "just",
      model: "test-model",
    });
    const analysis = latestAnalysis(db, job.id);
    expect(analysis?.score).toBe(77);
    expect(analysis?.gaps).toEqual(["Kubernetes"]);
    expect(analysis?.model).toBe("test-model");
  });
});
describe("runs hu�rfanas", () => {
  it("marca interrumpidas las runs en 'running' al arrancar", () => {
    const db = openDatabase(":memory:");
    startRun(db, "manual", null);
    startRun(db, "scheduler", null);
    expect(failOrphanedRuns(db)).toBe(2);
    const runs = listRuns(db);
    expect(runs.every((r) => r.status === "failed")).toBe(true);
    expect(failOrphanedRuns(db)).toBe(0);
  });
});
