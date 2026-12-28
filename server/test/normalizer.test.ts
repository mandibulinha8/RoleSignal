import { describe, expect, it } from "vitest";
import {
  detectGeoConstraints,
  detectWorkMode,
  extractLanguages,
  extractTechnologies,
  extractYearsExperience,
  normalizeJob,
  parsePostedDate,
  parseSalary,
} from "../src/collector/normalizer.js";
import { makeRaw } from "./fixtures.js";

describe("parseSalary", () => {
  it("rango en euros con separador de miles y periodicidad anual", () => {
    const s = parseSalary("€60.000 - €75.000 al año");
    expect(s).toMatchObject({ min: 60000, max: 75000, currency: "EUR", period: "year" });
  });

  it("rango con k y sufijo /yr", () => {
    const s = parseSalary("$120k - $140k/yr");
    expect(s.min).toBe(120000);
    expect(s.max).toBe(140000);
    expect(s.currency).toBe("USD");
    expect(s.period).toBe("year");
  });

  it("rango por hora", () => {
    const s = parseSalary("25-35 €/hora");
    expect(s).toMatchObject({ min: 25, max: 35, currency: "EUR", period: "hour" });
  });

  it("rango mensual con coma decimal", () => {
    const s = parseSalary("€3.500 - €4.200/mes");
    expect(s.min).toBe(3500);
    expect(s.max).toBe(4200);
    expect(s.period).toBe("month");
  });

  it("sin texto devuelve desconocido", () => {
    expect(parseSalary(null)).toEqual({ min: null, max: null, currency: null, period: "unknown" });
  });
});

describe("extractTechnologies", () => {
  it("detecta stack y señales de IA", () => {
    const text =
      "Buscamos alguien con Playwright, Selenium y Cypress, TypeScript, Docker, Jenkins, MCP, agentes y LLMs locales.";
    const techs = extractTechnologies(text);
    for (const expected of ["Playwright", "Selenium", "Cypress", "TypeScript", "Docker", "Jenkins", "MCP", "AI Agents", "LLMs"]) {
      expect(techs).toContain(expected);
    }
  });

  it("no confunde java con javascript", () => {
    const techs = extractTechnologies("We use JavaScript and Java.");
    expect(techs).toContain("JavaScript");
    expect(techs).toContain("Java");
  });
});

describe("detectWorkMode", () => {
  it("remote desde ubicación con (Remote)", () => {
    expect(detectWorkMode("Barcelona (Remote)", null, "")).toBe("remote");
  });
  it("hybrid cuando aparece híbrido", () => {
    expect(detectWorkMode("Madrid, modelo híbrido", null, "")).toBe("hybrid");
  });
  it("on_site presencial", () => {
    expect(detectWorkMode("Valencia", "On-site office in Valencia", "")).toBe("on_site");
  });
  it("unknown sin pistas", () => {
    expect(detectWorkMode(null, "Great team.", "")).toBe("unknown");
  });
});

describe("parsePostedDate", () => {
  it("convierte 'Hace 3 días'", () => {
    const iso = parsePostedDate("Hace 3 días");
    const expected = new Date(Date.now() - 3 * 86400_000).toISOString().slice(0, 10);
    expect(iso).toBe(expected);
  });
  it("convierte '2 weeks ago'", () => {
    const iso = parsePostedDate("2 weeks ago");
    const days = (Date.now() - new Date(iso!).getTime()) / 86400_000;
    expect(days).toBeGreaterThan(13);
    expect(days).toBeLessThan(15);
  });
  it("'Just posted' es hoy", () => {
    expect(parsePostedDate("Just posted")).toBe(new Date().toISOString().slice(0, 10));
  });
});

describe("extractYearsExperience / languages / geo", () => {
  it("años desde criteria", () => {
    expect(
      extractYearsExperience([{ label: "Years of experience", value: "5+ years required" }], ""),
    ).toBe("5+");
  });
  it("años desde descripción", () => {
    expect(extractYearsExperience([], "Minimum 4 years of experience in QA.")).toBe("4+");
  });
  it("idiomas desde criteria", () => {
    expect(
      extractLanguages([{ label: "Language", value: "Spanish, English" }]),
    ).toEqual(["Spanish", "English"]);
  });
  it("restricciones geográficas", () => {
    const hits = detectGeoConstraints(
      "Great team.\nYou must be based in Spain and live in the CET timezone.\nFun perks.",
    );
    expect(hits.some((h) => /based in Spain/i.test(h))).toBe(true);
  });
});

describe("normalizeJob", () => {
  it("normaliza una oferta completa", () => {
    const job = normalizeJob(makeRaw());
    expect(job.title).toBe("Senior QA Automation Engineer");
    expect(job.companyName).toBe("Empresa A");
    expect(job.workMode).toBe("remote");
    expect(job.salary.min).toBe(60000);
    expect(job.salary.max).toBe(75000);
    expect(job.salary.currency).toBe("EUR");
    expect(job.salary.period).toBe("year");
    expect(job.contractType).toBe("full_time");
    expect(job.technologies).toContain("Playwright");
    expect(job.technologies).toContain("TypeScript");
    expect(job.mustHave.length).toBeGreaterThan(0);
    expect(job.niceToHave.length).toBeGreaterThan(0);
    expect(job.benefits.length).toBeGreaterThan(0);
    expect(job.contentHash).toMatch(/^[0-9a-f]{32}$/);
    expect(job.postedDate).not.toBeNull();
  });

  it("el hash cambia cuando cambia la descripción", () => {
    const a = normalizeJob(makeRaw());
    const b = normalizeJob(makeRaw({ description: "Otra descripción completamente distinta." }));
    expect(a.contentHash).not.toBe(b.contentHash);
  });
});