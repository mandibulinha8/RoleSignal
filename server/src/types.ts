/** Tipos compartidos del dominio RoleSignal. */

export type WorkMode = "remote" | "hybrid" | "on_site" | "unknown";
export type JobStatus = "active" | "closed" | "stale";
export type ApplicationStatus =
  | "nueva"
  | "guardada"
  | "pendiente_aplicar"
  | "aplicada"
  | "entrevista"
  | "rechazada"
  | "descartada"
  | "oferta_recibida";
export type RunStatus = "running" | "completed" | "failed" | "blocked";
export type RunTrigger = "manual" | "scheduler" | "import";

export const APPLICATION_STATUSES: ApplicationStatus[] = [
  "nueva",
  "guardada",
  "pendiente_aplicar",
  "aplicada",
  "entrevista",
  "rechazada",
  "descartada",
  "oferta_recibida",
];

/** Búsqueda configurable en LinkedIn Jobs. */
export interface JobQuery {
  name?: string;
  keywords: string;
  location: string;
  remote: boolean;
  /** Ventana de antigüedad: r86400 (24h), r604800 (semana), r2592000 (mes). */
  tpr?: string | null;
  /** Niveles de experiencia de LinkedIn (f_E): 3 associate, 4 mid-senior, 5 director… */
  experience?: number[];
}

/** Oferta cruda descubierta en la búsqueda (antes de abrir el detalle). */
export interface Listing {
  linkedinId: string;
  url: string;
  title?: string;
  company?: string;
  location?: string;
  easyApply?: boolean;
}

/** Campos extraídos de la página de detalle de LinkedIn. */
export interface RawScrape {
  linkedinId: string;
  url: string;
  title: string | null;
  company: string | null;
  location: string | null;
  postedText: string | null;
  salaryText: string | null;
  criteria: Array<{ label: string; value: string }>;
  description: string | null;
  easyApply: boolean | null;
  externalUrl: string | null;
  closed: boolean;
}

export interface ParsedSalary {
  min: number | null;
  max: number | null;
  currency: string | null;
  period: "year" | "month" | "hour" | "day" | "unknown";
}

/** Oferta normalizada lista para persistir. */
export interface Job {
  id: number;
  linkedinId: string;
  canonicalUrl: string;
  externalUrl: string | null;
  title: string;
  companyName: string | null;
  companyId: number | null;
  location: string | null;
  workMode: WorkMode;
  postedDate: string | null;
  postedText: string | null;
  description: string | null;
  responsibilities: string[];
  mustHave: string[];
  niceToHave: string[];
  technologies: string[];
  yearsExperience: string | null;
  languages: string[];
  contractType: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryPeriod: string | null;
  benefits: string[];
  geoConstraints: string[];
  easyApply: boolean | null;
  source: "linkedin" | "manual";
  status: JobStatus;
  applicationStatus: ApplicationStatus;
  contentHash: string;
  analysisHash: string | null;
  republishedFrom: number | null;
  firstSeenAt: string;
  lastSeenAt: string;
  analyzedAt: string | null;
}

/** Ofertas listadas en el feed (con score joins). */
export interface JobListItem extends Job {
  score: number | null;
  category: string | null;
  analysisSummary?: string | null;
}

export interface Subscores {
  technical: number;
  location: number;
  salary: number;
  experience: number;
  ai: number;
}

export interface Analysis {
  id: number;
  jobId: number;
  score: number;
  category: string;
  subscores: Subscores;
  weights: Record<string, number>;
  summary: string;
  whatTheySeek: string;
  whatTheyOffer: string;
  technologies: string[];
  meets: string[];
  gaps: string[];
  unknowns: string[];
  discardReasons: string[];
  growth: string;
  aiPresence: string;
  recommendation: string;
  justification: string;
  model: string;
  createdAt: string;
}

export interface RunSummary {
  topOpportunities: Array<{
    jobId: number;
    title: string;
    company: string | null;
    score: number;
    category: string;
  }>;
  topSalaries: Array<{
    jobId: number;
    title: string;
    company: string | null;
    min: number | null;
    max: number | null;
    currency: string | null;
    period: string | null;
  }>;
  newTrends: string[];
  errors: string[];
}

export interface Run {
  id: number;
  startedAt: string;
  finishedAt: string | null;
  status: RunStatus;
  trigger: RunTrigger;
  queries: JobQuery[] | null;
  discovered: number;
  newJobs: number;
  analyzed: number;
  errors: string[];
  summary: RunSummary | null;
  summaryMd: string | null;
}

export interface Weights {
  technical: number;
  location: number;
  salary: number;
  experience: number;
  ai: number;
}

export interface Settings {
  language: "es" | "en";
  profile: string;
  positions: string[];
  locations: string[];
  desiredSalary: string | null;
  weights: Weights;
  keywords: string[];
  excludedCompanies: string[];
  llmBaseUrl: string;
  llmModel: string;
  queries: JobQuery[];
  runIntervalHours: number;
  schedulerEnabled: boolean;
  maxJobsPerRun: number;
  headless: "auto" | "always" | "never";
  throttleMsMin: number;
  throttleMsMax: number;
  staleDays: number;
}

export interface MarketStats {
  generatedAt: string;
  totals: { jobs: number; active: number; analyzed: number; withSalary: number };
  topTechnologies: Array<{ name: string; count: number }>;
  qaTools: Array<{ name: string; count: number }>;
  aiSignals: { mcp: number; agents: number; llm: number; aiTesting: number };
  salary: {
    published: number;
    min: number | null;
    max: number | null;
    median: number | null;
    top: Array<{
      title: string;
      company: string | null;
      min: number | null;
      max: number | null;
      currency: string | null;
      period: string | null;
    }>;
  };
  topGaps: Array<{ text: string; count: number }>;
  suggestedSkills: string[];
  evolution: Array<{ month: string; jobs: number; avgScore: number | null }>;
  byWorkMode: Record<string, number>;
  byCategory: Record<string, number>;
}

export interface MarketNarrative {
  trends: string[];
  skills: string[];
  notes: string[];
}