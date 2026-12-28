import { describe, expect, it } from "vitest";
import { categoryFor, computeScore } from "../src/scoring/scorer.js";
import type { Subscores, Weights } from "../src/types.js";

const WEIGHTS: Weights = { technical: 30, location: 20, salary: 20, experience: 15, ai: 15 };

describe("computeScore", () => {
  it("aplica los pesos configurables", () => {
    const subscores: Subscores = { technical: 90, location: 100, salary: 50, experience: 80, ai: 60 };
    // (30*90 + 20*100 + 20*50 + 15*80 + 15*60) / 100 = 2700+2000+1000+1200+900 = 7800/100 = 78
    expect(computeScore(subscores, WEIGHTS)).toBe(78);
  });

  it("pesos distintos cambian el resultado", () => {
    const subscores: Subscores = { technical: 100, location: 0, salary: 0, experience: 0, ai: 0 };
    const equal: Weights = { technical: 20, location: 20, salary: 20, experience: 20, ai: 20 };
    expect(computeScore(subscores, equal)).toBe(20);
    expect(computeScore(subscores, WEIGHTS)).toBe(30);
  });

  it("salario desconocido (50) no descarta automáticamente", () => {
    const subscores: Subscores = { technical: 90, location: 90, salary: 50, experience: 90, ai: 50 };
    const score = computeScore(subscores, WEIGHTS);
    expect(score).toBeGreaterThanOrEqual(60); // sigue siendo "Interesante"
  });

  it("suma cero de pesos usa la media", () => {
    const subscores: Subscores = { technical: 80, location: 60, salary: 40, experience: 20, ai: 0 };
    expect(computeScore(subscores, { technical: 0, location: 0, salary: 0, experience: 0, ai: 0 })).toBe(40);
  });

  it("satura valores fuera de rango", () => {
    const subscores = { technical: 150, location: -10, salary: 50, experience: 50, ai: 50 } as Subscores;
    const score = computeScore(subscores, WEIGHTS);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });
});

describe("categoryFor", () => {
  it("respeta los tramos del proyecto", () => {
    expect(categoryFor(95)).toBe("Excelente oportunidad");
    expect(categoryFor(90)).toBe("Excelente oportunidad");
    expect(categoryFor(89)).toBe("Muy recomendable");
    expect(categoryFor(75)).toBe("Muy recomendable");
    expect(categoryFor(74)).toBe("Interesante");
    expect(categoryFor(60)).toBe("Interesante");
    expect(categoryFor(59)).toBe("Compatibilidad limitada");
    expect(categoryFor(40)).toBe("Compatibilidad limitada");
    expect(categoryFor(39)).toBe("Poco relevante");
    expect(categoryFor(0)).toBe("Poco relevante");
  });
});