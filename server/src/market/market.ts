import { all, type DB } from "../db/index.js";
import { chatJson } from "../llm/client.js";
import { MarketNarrativeSchema, type MarketNarrativeParsed } from "../llm/schemas.js";
import type { MarketNarrative, MarketStats, Settings } from "../types.js";

const QA_TOOLS = [
  "Playwright",
  "Selenium",
  "Cypress",
  "Appium",
  "TestNG",
  "JUnit",
  "pytest",
  "Robot Framework",
  "Allure",
  "Jest",
  "Vitest",
];

interface MarketRow {
  id: number;
  technologies: string;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: string | null;
  work_mode: string;
  title: string;
  company_name: string | null;
  first_seen_at: string;
  status: string;
  score: number | null;
  category: string | null;
  gaps: string | null;
}

function parseArray(value: unknown): string[] {
  if (Array.isArray(value)) return value as string[];
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      /* ignore */
    }
  }
  return [];
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/** Estadísticas deterministas de la muestra recopilada (sin LLM). */
export function computeMarketStats(db: DB, profile: string): MarketStats {
  const rows = all<MarketRow>(
    db,
    `SELECT j.id, j.technologies, j.salary_min, j.salary_max, j.salary_currency, j.salary_period,
            j.work_mode, j.title, j.company_name, j.first_seen_at, j.status,
            a.score, a.category, a.gaps
     FROM jobs j
     LEFT JOIN analyses a ON a.id = (
       SELECT id FROM analyses WHERE job_id = j.id ORDER BY id DESC LIMIT 1
     )`,
  );

  const techCounts = new Map<string, number>();
  const aiSignals = { mcp: 0, agents: 0, llm: 0, aiTesting: 0 };
  const byWorkMode: Record<string, number> = {};
  const byCategory: Record<string, number> = {};
  const gapCounts = new Map<string, number>();
  const evolution = new Map<string, { jobs: number; scoreSum: number; scored: number }>();
  const salaryValues: number[] = [];
  const salaryTop: MarketStats["salary"]["top"] = [];

  for (const row of rows) {
    const techs = parseArray(row.technologies);
    for (const t of techs) techCounts.set(t, (techCounts.get(t) ?? 0) + 1);
    const lower = techs.map((t) => t.toLowerCase());
    if (lower.some((t) => t === "mcp")) aiSignals.mcp++;
    if (lower.some((t) => t.includes("agent"))) aiSignals.agents++;
    if (lower.some((t) => t === "llms" || t === "llm")) aiSignals.llm++;
    if (lower.some((t) => t.includes("ai testing"))) aiSignals.aiTesting++;

    byWorkMode[row.work_mode] = (byWorkMode[row.work_mode] ?? 0) + 1;
    const cat = row.category ?? "Sin analizar";
    byCategory[cat] = (byCategory[cat] ?? 0) + 1;

    for (const g of parseArray(row.gaps)) {
      const key = g.toLowerCase().trim();
      if (key.length > 3) gapCounts.set(key, (gapCounts.get(key) ?? 0) + 1);
    }

    const month = String(row.first_seen_at).slice(0, 7);
    const evo = evolution.get(month) ?? { jobs: 0, scoreSum: 0, scored: 0 };
    evo.jobs++;
    if (row.score != null) {
      evo.scoreSum += row.score;
      evo.scored++;
    }
    evolution.set(month, evo);

    if (row.salary_max != null || row.salary_min != null) {
      const mid = row.salary_max != null ? row.salary_max : row.salary_min!;
      const lo = row.salary_min != null ? row.salary_min : row.salary_max!;
      salaryValues.push(Math.round((lo + mid) / 2));
      salaryTop.push({
        title: row.title,
        company: row.company_name,
        min: row.salary_min,
        max: row.salary_max,
        currency: row.salary_currency,
        period: row.salary_period,
      });
    }
  }

  const topTechnologies = [...techCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const qaTools = QA_TOOLS.map((name) => ({ name, count: techCounts.get(name) ?? 0 })).sort(
    (a, b) => b.count - a.count,
  );

  const profileLower = profile.toLowerCase();
  const suggestedSkills = topTechnologies
    .filter((t) => !profileLower.includes(t.name.toLowerCase()))
    .slice(0, 8)
    .map((t) => t.name);

  const topGaps = [...gapCounts.entries()]
    .map(([text, count]) => ({ text, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  salaryTop.sort((a, b) => (b.max ?? b.min ?? 0) - (a.max ?? a.min ?? 0));

  const evolutionArr = [...evolution.entries()]
    .map(([month, e]) => ({
      month,
      jobs: e.jobs,
      avgScore: e.scored ? Math.round(e.scoreSum / e.scored) : null,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      jobs: rows.length,
      active: rows.filter((r) => r.status === "active").length,
      analyzed: rows.filter((r) => r.score != null).length,
      withSalary: salaryValues.length,
    },
    topTechnologies: topTechnologies.slice(0, 20),
    qaTools,
    aiSignals,
    salary: {
      published: salaryValues.length,
      min: salaryValues.length ? Math.min(...salaryValues) : null,
      max: salaryValues.length ? Math.max(...salaryValues) : null,
      median: median(salaryValues),
      top: salaryTop.slice(0, 5),
    },
    topGaps,
    suggestedSkills,
    evolution: evolutionArr,
    byWorkMode,
    byCategory,
  };
}

/** Síntesis narrativa de las estadísticas mediante el LLM local. */
export async function synthesizeMarketNarrative(
  settings: Settings,
  stats: MarketStats,
): Promise<MarketNarrativeParsed> {
  const en = settings.language === "en";
  const system = [
    en
      ? "You are a labour-market analyst for a senior candidate with an AI profile (LLMs, agents, MCP, RAG)."
      : "Eres analista de mercado laboral para un QA Automation Engineer senior con perfil IA (LLMs, agentes, MCP, RAG).",
    en
      ? "You will receive deterministic stats from THEIR LinkedIn job sample (not the global market)."
      : "Recibirás estadísticas deterministas de SU muestra de ofertas de LinkedIn (no del mercado global).",
    en
      ? "Reply with JSON only, keys: trends (trends observed in the sample), skills (skills to learn to improve employability), notes (notes and nuances: sample vs general market)."
      : "Responde solo JSON con claves: trends (tendencias observadas en la muestra), skills (habilidades a aprender para mejorar empleabilidad), notes (notas y matices: diferencia muestra vs mercado general).",
    en
      ? "Each item: 1-2 sentences in English. Do not invent figures beyond the given stats."
      : "Cada elemento: 1-2 frases en español. No inventes cifras fuera de las estadísticas dadas.",
  ].join("\n");
  const user = JSON.stringify({ profile: settings.profile, stats }, null, 2);
  return chatJson(
    { baseUrl: settings.llmBaseUrl, model: settings.llmModel, system, user },
    (raw) => MarketNarrativeSchema.parse(JSON.parse(raw)),
  );
}