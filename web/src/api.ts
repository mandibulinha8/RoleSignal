/* Cliente de la API del backend. */

import { locale, translate, type Lang } from "./i18n";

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

export interface Job {
  id: number;
  linkedinId: string;
  canonicalUrl: string;
  externalUrl: string | null;
  title: string;
  companyName: string | null;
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
  firstSeenAt: string;
  lastSeenAt: string;
  analyzedAt: string | null;
}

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
  topOpportunities: Array<{ jobId: number; title: string; company: string | null; score: number; category: string }>;
  topSalaries: Array<{ jobId: number; title: string; company: string | null; min: number | null; max: number | null; currency: string | null; period: string | null }>;
  newTrends: string[];
  errors: string[];
}

export interface Run {
  id: number;
  startedAt: string;
  finishedAt: string | null;
  status: "running" | "completed" | "failed" | "blocked";
  trigger: string;
  discovered: number;
  newJobs: number;
  analyzed: number;
  errors: string[];
  summary: RunSummary | null;
  summaryMd: string | null;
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
    top: Array<{ title: string; company: string | null; min: number | null; max: number | null; currency: string | null; period: string | null }>;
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

export interface Weights {
  technical: number;
  location: number;
  salary: number;
  experience: number;
  ai: number;
}

export interface JobQuery {
  name?: string;
  keywords: string;
  location: string;
  remote: boolean;
  tpr?: string | null;
  experience?: number[];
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

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

const base = "/api";

export const api = {
  health: () => fetch(`${base}/health`).then((r) => handle<{ ok: boolean; jobs: number; llmModel: string }>(r)),
  jobs: (params?: URLSearchParams) =>
    fetch(`${base}/jobs${params && params.toString() ? `?${params.toString()}` : ""}`).then((r) =>
      handle<{ jobs: JobListItem[]; total: number }>(r),
    ),
  job: (id: number) => fetch(`${base}/jobs/${id}`).then((r) => handle<{ job: Job; analysis: Analysis | null }>(r)),
  patchJob: (id: number, patch: Partial<Pick<Job, "applicationStatus" | "status">>) =>
    fetch(`${base}/jobs/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }).then((r) => handle<{ job: Job; analysis: Analysis | null }>(r)),
  settings: () => fetch(`${base}/settings`).then((r) => handle<Settings>(r)),
  importCv: (cvFile?: string) =>
    fetch(`${base}/profile/import-cv`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cvFile ? { path: cvFile } : {}),
    }).then((r) => handle<{ cvFile: string; settings: Settings }>(r)),
  saveSettings: (patch: Partial<Settings>) =>
    fetch(`${base}/settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }).then((r) => handle<Settings>(r)),
  market: () =>
    fetch(`${base}/market`).then((r) =>
      handle<{ stats: MarketStats; snapshot: { createdAt: string; narrative: MarketNarrative | null } | null }>(r),
    ),
  synthesize: () =>
    fetch(`${base}/market/synthesize`, { method: "POST" }).then((r) =>
      handle<{ narrative: MarketNarrative; stats: MarketStats }>(r),
    ),
  runs: () => fetch(`${base}/runs`).then((r) => handle<Run[]>(r)),
  run: (id: number) => fetch(`${base}/runs/${id}`).then((r) => handle<{ run: Run; log: string[] }>(r)),
  activeRun: () =>
    fetch(`${base}/runs/active`).then((r) => handle<{ active: boolean; runId: number | null; log: string[] }>(r)),
  triggerRun: (body: { force?: boolean; urls?: string[]; limit?: number }) =>
    fetch(`${base}/runs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => handle<{ started: boolean }>(r)),
  exportUrl: (id: number, format: "md" | "csv" | "json") => `${base}/runs/${id}/export?format=${format}`,
  login: () => fetch(`${base}/login`, { method: "POST" }).then((r) => handle<{ waiting: boolean; message: string }>(r)),
  authStatus: () =>
    fetch(`${base}/auth/status`).then((r) => handle<{ waiting: boolean; loggedIn: boolean | null; message: string }>(r)),
};

/* ---------------------------------------------------------- formateadores */

export function formatSalary(
  job: Pick<Job, "salaryMin" | "salaryMax" | "salaryCurrency" | "salaryPeriod">,
  lang: Lang = "es",
): string {
  const cur = job.salaryCurrency ?? "";
  const k = (n: number): string => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
  const per =
    job.salaryPeriod === "year"
      ? translate(lang, "salary.perYear")
      : job.salaryPeriod === "month"
        ? translate(lang, "salary.perMonth")
        : job.salaryPeriod === "hour"
          ? translate(lang, "salary.perHour")
          : job.salaryPeriod === "day"
            ? translate(lang, "salary.perDay")
            : "";
  if (job.salaryMin != null && job.salaryMax != null) {
    if (job.salaryMin === job.salaryMax) return `${cur} ${k(job.salaryMin)}${per}`.trim();
    return `${cur} ${k(job.salaryMin)} – ${k(job.salaryMax)}${per}`.trim();
  }
  if (job.salaryMin != null) return `${cur} ${k(job.salaryMin)}+${per}`.trim();
  if (job.salaryMax != null) return `${cur} ${translate(lang, "salary.upTo")} ${k(job.salaryMax)}${per}`.trim();
  return translate(lang, "salary.notPublished");
}

export function formatSalaryExact(
  job: Pick<Job, "salaryMin" | "salaryMax" | "salaryCurrency" | "salaryPeriod">,
  lang: Lang = "es",
): string {
  const cur = job.salaryCurrency ?? "";
  const fmt = (n: number): string => n.toLocaleString(locale(lang));
  const per =
    job.salaryPeriod === "year"
      ? translate(lang, "salary.exactYear")
      : job.salaryPeriod === "month"
        ? translate(lang, "salary.exactMonth")
        : job.salaryPeriod === "hour"
          ? translate(lang, "salary.exactHour")
          : "";
  if (job.salaryMin != null && job.salaryMax != null) {
    if (job.salaryMin === job.salaryMax) return `${cur} ${fmt(job.salaryMin)}${per}`.trim();
    return `${cur} ${fmt(job.salaryMin)} – ${fmt(job.salaryMax)}${per}`.trim();
  }
  if (job.salaryMin != null) return `${cur} ${fmt(job.salaryMin)}+${per}`.trim();
  if (job.salaryMax != null) return `${cur} ${translate(lang, "salary.upTo")} ${fmt(job.salaryMax)}${per}`.trim();
  return translate(lang, "salary.notPublished");
}

export function relativeDays(iso: string | null, lang: Lang = "es"): string {
  if (!iso) return "—";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400_000);
  if (days <= 0) return translate(lang, "rel.today");
  if (days === 1) return translate(lang, "rel.oneDay");
  if (days < 30) return translate(lang, "rel.days", { n: days });
  const months = Math.floor(days / 30);
  return months === 1 ? translate(lang, "rel.oneMonth") : translate(lang, "rel.months", { n: months });
}

export function workModeLabel(mode: WorkMode, lang: Lang = "es"): string {
  switch (mode) {
    case "remote":
      return translate(lang, "workMode.remote");
    case "hybrid":
      return translate(lang, "workMode.hybrid");
    case "on_site":
      return translate(lang, "workMode.onSite");
    default:
      return translate(lang, "workMode.unknown");
  }
}

export function scoreClass(score: number | null): "" | "mid" | "low" {
  if (score == null) return "low";
  if (score >= 75) return "";
  if (score >= 60) return "mid";
  return "low";
}