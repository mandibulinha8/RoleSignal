import type { Subscores, Weights } from "../types.js";

export const WEIGHT_KEYS = ["technical", "location", "salary", "experience", "ai"] as const;

function clamp(n: number): number {
  if (!Number.isFinite(n)) return 50;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Puntuación ponderada 0-100 a partir de sub-puntuaciones del LLM y pesos configurables. */
export function computeScore(subscores: Subscores, weights: Weights): number {
  let weighted = 0;
  let weightSum = 0;
  for (const key of WEIGHT_KEYS) {
    const w = Number(weights[key]) || 0;
    const s = clamp(subscores[key]);
    weighted += w * s;
    weightSum += w;
  }
  if (weightSum === 0) {
    const mean = WEIGHT_KEYS.reduce((acc, k) => acc + clamp(subscores[k]), 0) / WEIGHT_KEYS.length;
    return Math.round(mean);
  }
  return Math.round(weighted / weightSum);
}

export function categoryFor(score: number): string {
  if (score >= 90) return "Excelente oportunidad";
  if (score >= 75) return "Muy recomendable";
  if (score >= 60) return "Interesante";
  if (score >= 40) return "Compatibilidad limitada";
  return "Poco relevante";
}