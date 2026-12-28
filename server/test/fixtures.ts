import type { AnalysisParsed } from "../src/llm/schemas.js";
import type { RawScrape } from "../src/types.js";

/** Oferta realista de LinkedIn para tests. */
export function makeRaw(overrides: Partial<RawScrape> = {}): RawScrape {
  return {
    linkedinId: "4001",
    url: "https://www.linkedin.com/jobs/view/4001/",
    title: "Senior QA Automation Engineer",
    company: "Empresa A",
    location: "Barcelona (Remote)",
    postedText: "Hace 2 días",
    salaryText: "€60.000 - €75.000 al año",
    criteria: [
      { label: "Experience level", value: "Mid-Senior level" },
      { label: "Employment type", value: "Full-time" },
    ],
    description: [
      "Senior QA Automation Engineer para producto SaaS.",
      "Responsibilities:",
      "Build Playwright test frameworks.",
      "Evaluate LLM outputs with automated checks.",
      "Requirements:",
      "5+ years QA automation.",
      "TypeScript and Playwright.",
      "Nice to have:",
      "MCP and agents experience.",
      "Benefits:",
      "Remote work.",
      "Private medical insurance.",
    ].join("\n"),
    easyApply: false,
    externalUrl: null,
    closed: false,
    ...overrides,
  };
}

export function makeAnalysis(overrides: Partial<AnalysisParsed> = {}): AnalysisParsed {
  return {
    subscores: { technical: 90, location: 95, salary: 70, experience: 85, ai: 80 },
    summary: "Oferta de QA automation senior con foco en IA.",
    whatTheySeek: "Ingeniero QA con frameworks de automatización y evaluación de LLMs.",
    whatTheyOffer: "Trabajo remoto y seguro médico privado.",
    technologies: ["Playwright", "TypeScript", "MCP"],
    meets: ["Playwright", "TypeScript"],
    gaps: [],
    unknowns: [],
    discardReasons: [],
    growth: "Liderazgo técnico en calidad.",
    aiPresence: "alta",
    recommendation: "aplicar",
    justification: "Alta compatibilidad técnica y de modalidad.",
    ...overrides,
  };
}