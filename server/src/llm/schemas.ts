import { z } from "zod";

/** Número 0-100 tolerante (acepta strings tipo "85/100"). */
const boundedNumber = z
  .union([z.number(), z.string()])
  .transform((v) => {
    const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d.-]/g, ""));
    const safe = Number.isFinite(n) ? n : 50;
    return Math.max(0, Math.min(100, Math.round(safe)));
  });

export const SubscoresSchema = z.object({
  technical: boundedNumber,
  location: boundedNumber,
  salary: boundedNumber,
  experience: boundedNumber,
  ai: boundedNumber,
});

/** Acepta string o array de strings (el LLM a veces devuelve listas). */
const flexibleString = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v.join(" ").trim() : v));

export const AnalysisSchema = z.object({
  subscores: SubscoresSchema,
  summary: flexibleString,
  whatTheySeek: flexibleString,
  whatTheyOffer: flexibleString,
  technologies: z.array(z.string()).default([]),
  meets: z.array(z.string()).default([]),
  gaps: z.array(z.string()).default([]),
  unknowns: z.array(z.string()).default([]),
  discardReasons: z.array(z.string()).default([]),
  growth: flexibleString.default(""),
  aiPresence: z.enum(["alta", "media", "baja", "ninguna"]).catch("media"),
  recommendation: z.enum(["aplicar", "valorar", "descartar"]).catch("valorar"),
  justification: flexibleString,
});

export type AnalysisParsed = z.infer<typeof AnalysisSchema>;

export const MarketNarrativeSchema = z.object({
  trends: z.array(z.string()).default([]),
  skills: z.array(z.string()).default([]),
  notes: z.array(z.string()).default([]),
});

export type MarketNarrativeParsed = z.infer<typeof MarketNarrativeSchema>;