import { describe, expect, it } from "vitest";
import { openDatabase, run as dbRun } from "../src/db/index.js";
import { DEFAULT_SETTINGS, saveAnalysis, upsertJob } from "../src/db/repos.js";
import { normalizeJob } from "../src/collector/normalizer.js";
import { computeMarketStats } from "../src/market/market.js";
import { makeRaw } from "./fixtures.js";

let seedSeq = 0;

function seed(
  db: ReturnType<typeof openDatabase>,
  techs: string[],
  salary: [number, number] | null,
  score: number,
  gaps: string[] = [],
  month = "2026-12",
): void {
  seedSeq += 1;
  const raw = makeRaw({
    linkedinId: `41${String(100 + seedSeq)}`,
    company: `Empresa ${seedSeq}`,
    salaryText: salary ? `€${salary[0].toLocaleString("es")} - €${salary[1].toLocaleString("es")} al año` : null,
    description: `Tech stack: ${techs.join(", ")}.`,
  });
  const normalized = normalizeJob(raw);
  // Fuerza tecnologías deterministas para el test.
  const up = upsertJob(db, {
    linkedinId: normalized.linkedinId,
    canonicalUrl: normalized.canonicalUrl,
    externalUrl: null,
    title: normalized.title,
    companyName: normalized.companyName,
    location: normalized.location,
    workMode: normalized.workMode,
    postedDate: normalized.postedDate,
    postedText: normalized.postedText,
    description: normalized.description,
    responsibilities: [],
    mustHave: [],
    niceToHave: [],
    technologies: techs,
    yearsExperience: null,
    languages: [],
    contractType: null,
    salaryMin: salary ? salary[0] : null,
    salaryMax: salary ? salary[1] : null,
    salaryCurrency: salary ? "EUR" : null,
    salaryPeriod: salary ? "year" : null,
    benefits: [],
    geoConstraints: [],
    easyApply: null,
    closed: false,
    contentHash: `${techs.join("|")}-${score}`,
  });
  if (score > 0) {
    saveAnalysis(db, up.job.id, {
      score,
      category: score >= 75 ? "Muy recomendable" : "Interesante",
      subscores: { technical: score, location: score, salary: score, experience: score, ai: score },
      weights: DEFAULT_SETTINGS.weights,
      summary: "s",
      whatTheySeek: "s",
      whatTheyOffer: "s",
      technologies: techs,
      meets: [],
      gaps,
      unknowns: [],
      discardReasons: [],
      growth: "",
      aiPresence: "media",
      recommendation: "valorar",
      justification: "j",
      model: "test",
    });
  }
  if (month !== "2026-12") {
    dbRun(db, "UPDATE jobs SET first_seen_at = ? WHERE id = ?", `${month}-01T00:00:00.000Z`, up.job.id);
  }
}

describe("market intelligence", () => {
  it("agrega tecnologías, herramientas QA, salarios y carencias", () => {
    const db = openDatabase(":memory:");
    seed(db, ["Playwright", "TypeScript", "MCP", "Kubernetes"], [60000, 80000], 85, ["Kubernetes"]);
    seed(db, ["Playwright", "Selenium"], [70000, 90000], 78, ["Kubernetes"]);
    seed(db, ["Cypress", "TypeScript"], null, 65, ["GraphQL"]);

    const stats = computeMarketStats(db, DEFAULT_SETTINGS.profile);
    expect(stats.totals.jobs).toBe(3);
    expect(stats.totals.analyzed).toBe(3);
    expect(stats.totals.withSalary).toBe(2);

    const tech = stats.topTechnologies.find((t) => t.name === "Playwright");
    expect(tech?.count).toBe(2);
    const qa = stats.qaTools.find((t) => t.name === "Playwright");
    expect(qa?.count).toBe(2);

    expect(stats.aiSignals.mcp).toBe(1);
    expect(stats.salary.median).toBe(75000);
    expect(stats.salary.top[0].max).toBe(90000);

    expect(stats.topGaps[0].text).toBe("kubernetes");
    expect(stats.topGaps[0].count).toBe(2);

    // Kubernetes no está en el perfil → sugerencia.
    expect(stats.suggestedSkills).toContain("Kubernetes");
    // Playwright sí está en el perfil → no se sugiere.
    expect(stats.suggestedSkills).not.toContain("Playwright");

    expect(stats.byCategory["Muy recomendable"]).toBe(2);
    expect(stats.byWorkMode.remote).toBe(3);
  });

  it("calcula la evolución temporal", () => {
    const db = openDatabase(":memory:");
    seed(db, ["Playwright"], [60000, 70000], 80, [], "2026-10");
    seed(db, ["Playwright"], [65000, 75000], 90, [], "2026-11");
    seed(db, ["Playwright"], [70000, 80000], 88, [], "2026-12");
    const stats = computeMarketStats(db, DEFAULT_SETTINGS.profile);
    expect(stats.evolution.map((e) => e.month)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(stats.evolution[1].avgScore).toBe(90);
  });
});