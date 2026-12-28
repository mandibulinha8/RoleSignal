import { afterAll, describe, expect, it } from "vitest";
import { openDatabase } from "../src/db/index.js";
import { createApiServer } from "../src/api/server.js";
import { saveAnalysis, upsertJob } from "../src/db/repos.js";
import { normalizeJob } from "../src/collector/normalizer.js";
import { DEFAULT_SETTINGS } from "../src/db/repos.js";
import { makeAnalysis, makeRaw } from "./fixtures.js";

const db = openDatabase(":memory:");

const normalized = normalizeJob(makeRaw());
const upserted = upsertJob(db, {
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
const analysis = makeAnalysis();
saveAnalysis(db, upserted.job.id, {
  score: 82,
  category: "Muy recomendable",
  subscores: analysis.subscores,
  weights: DEFAULT_SETTINGS.weights,
  summary: analysis.summary,
  whatTheySeek: analysis.whatTheySeek,
  whatTheyOffer: analysis.whatTheyOffer,
  technologies: analysis.technologies,
  meets: analysis.meets,
  gaps: analysis.gaps,
  unknowns: analysis.unknowns,
  discardReasons: analysis.discardReasons,
  growth: analysis.growth,
  aiPresence: analysis.aiPresence,
  recommendation: analysis.recommendation,
  justification: analysis.justification,
  model: "test-model",
});

const api = createApiServer({ db, port: 0 });
let baseUrl = "";

afterAll(() => api.stop());

describe("API REST", () => {
  it("arranca y responde health", async () => {
    const port = await api.listen();
    baseUrl = `http://127.0.0.1:${port}`;
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.ok).toBe(true);
    const body = await res.json();
    expect(body.ok).toBe(true);
  });

  it("lista ofertas con score", async () => {
    const res = await fetch(`${baseUrl}/api/jobs`);
    const body = await res.json();
    expect(body.total).toBeGreaterThanOrEqual(1);
    expect(body.jobs[0].score).toBe(82);
  });

  it("filtra ofertas por score mínimo", async () => {
    const res = await fetch(`${baseUrl}/api/jobs?minScore=90`);
    const body = await res.json();
    expect(body.total).toBe(0);
  });

  it("devuelve detalle de oferta con análisis", async () => {
    const res = await fetch(`${baseUrl}/api/jobs/${upserted.job.id}`);
    const body = await res.json();
    expect(body.job.id).toBe(upserted.job.id);
    expect(body.analysis.score).toBe(82);
    expect(body.analysis.subscores.technical).toBe(90);
  });

  it("actualiza el estado de candidatura", async () => {
    const res = await fetch(`${baseUrl}/api/jobs/${upserted.job.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ applicationStatus: "aplicada" }),
    });
    const body = await res.json();
    expect(body.job.applicationStatus).toBe("aplicada");
  });

  it("rechaza applicationStatus inválido", async () => {
    const res = await fetch(`${baseUrl}/api/jobs/${upserted.job.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ applicationStatus: "cualquiera" }),
    });
    expect(res.status).toBe(400);
  });

  it("guarda settings", async () => {
    const res = await fetch(`${baseUrl}/api/settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ maxJobsPerRun: 17 }),
    });
    const body = await res.json();
    expect(body.maxJobsPerRun).toBe(17);
    const get = await (await fetch(`${baseUrl}/api/settings`)).json();
    expect(get.maxJobsPerRun).toBe(17);
  });

  it("devuelve market intelligence", async () => {
    const res = await fetch(`${baseUrl}/api/market`);
    const body = await res.json();
    expect(body.stats.totals.jobs).toBeGreaterThanOrEqual(1);
    expect(body.stats.topTechnologies.length).toBeGreaterThan(0);
  });

  it("lista ejecuciones", async () => {
    const res = await fetch(`${baseUrl}/api/runs`);
    const body = await res.json();
    expect(Array.isArray(body)).toBe(true);
  });
});