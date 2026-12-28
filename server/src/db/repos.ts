import { all, get, insert, run, type DB } from "./index.js";
import type {
  Analysis,
  ApplicationStatus,
  Job,
  JobListItem,
  JobQuery,
  JobStatus,
  MarketNarrative,
  MarketStats,
  Run,
  RunSummary,
  RunTrigger,
  Settings,
  Subscores,
  Weights,
} from "../types.js";

/* ---------------------------------------------------------------- helpers */

function parseJsonArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === "string" && value.trim() !== "") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed as T[];
    } catch {
      /* ignore */
    }
  }
  return [];
}

function parseJsonObject<T>(value: unknown): T | null {
  if (value && typeof value === "object") return value as T;
  if (typeof value === "string" && value.trim() !== "") {
    try {
      return JSON.parse(value) as T;
    } catch {
      /* ignore */
    }
  }
  return null;
}

function jobFromRow(row: Record<string, unknown>): Job {
  return {
    id: Number(row.id),
    linkedinId: String(row.linkedin_id),
    canonicalUrl: String(row.canonical_url),
    externalUrl: (row.external_url as string | null) ?? null,
    title: String(row.title),
    companyName: (row.company_name as string | null) ?? null,
    companyId: (row.company_id as number | null) ?? null,
    location: (row.location as string | null) ?? null,
    workMode: (row.work_mode as Job["workMode"]) ?? "unknown",
    postedDate: (row.posted_date as string | null) ?? null,
    postedText: (row.posted_text as string | null) ?? null,
    description: (row.description as string | null) ?? null,
    responsibilities: parseJsonArray<string>(row.responsibilities),
    mustHave: parseJsonArray<string>(row.must_have),
    niceToHave: parseJsonArray<string>(row.nice_to_have),
    technologies: parseJsonArray<string>(row.technologies),
    yearsExperience: (row.years_experience as string | null) ?? null,
    languages: parseJsonArray<string>(row.languages),
    contractType: (row.contract_type as string | null) ?? null,
    salaryMin: (row.salary_min as number | null) ?? null,
    salaryMax: (row.salary_max as number | null) ?? null,
    salaryCurrency: (row.salary_currency as string | null) ?? null,
    salaryPeriod: (row.salary_period as string | null) ?? null,
    benefits: parseJsonArray<string>(row.benefits),
    geoConstraints: parseJsonArray<string>(row.geo_constraints),
    easyApply: row.easy_apply == null ? null : Number(row.easy_apply) === 1,
    source: (row.source as Job["source"]) ?? "linkedin",
    status: (row.status as JobStatus) ?? "active",
    applicationStatus: (row.application_status as ApplicationStatus) ?? "nueva",
    contentHash: String(row.content_hash),
    analysisHash: (row.analysis_hash as string | null) ?? null,
    republishedFrom: (row.republished_from as number | null) ?? null,
    firstSeenAt: String(row.first_seen_at),
    lastSeenAt: String(row.last_seen_at),
    analyzedAt: (row.analyzed_at as string | null) ?? null,
  };
}

function analysisFromRow(row: Record<string, unknown>): Analysis {
  return {
    id: Number(row.id),
    jobId: Number(row.job_id),
    score: Number(row.score),
    category: String(row.category),
    subscores: parseJsonObject<Subscores>(row.subscores) ?? {
      technical: 0,
      location: 0,
      salary: 0,
      experience: 0,
      ai: 0,
    },
    weights: parseJsonObject<Record<string, number>>(row.weights_snapshot) ?? {},
    summary: (row.summary as string | null) ?? "",
    whatTheySeek: (row.what_they_seek as string | null) ?? "",
    whatTheyOffer: (row.what_they_offer as string | null) ?? "",
    technologies: parseJsonArray<string>(row.technologies),
    meets: parseJsonArray<string>(row.meets),
    gaps: parseJsonArray<string>(row.gaps),
    unknowns: parseJsonArray<string>(row.unknowns),
    discardReasons: parseJsonArray<string>(row.discard_reasons),
    growth: (row.growth as string | null) ?? "",
    aiPresence: (row.ai_presence as string | null) ?? "",
    recommendation: (row.recommendation as string | null) ?? "",
    justification: (row.justification as string | null) ?? "",
    model: (row.model as string | null) ?? "",
    createdAt: String(row.created_at),
  };
}

function runFromRow(row: Record<string, unknown>): Run {
  return {
    id: Number(row.id),
    startedAt: String(row.started_at),
    finishedAt: (row.finished_at as string | null) ?? null,
    status: row.status as Run["status"],
    trigger: row.trigger as Run["trigger"],
    queries: parseJsonObject<JobQuery[]>(row.queries),
    discovered: Number(row.discovered),
    newJobs: Number(row.new_jobs),
    analyzed: Number(row.analyzed),
    errors: parseJsonArray<string>(row.errors),
    summary: parseJsonObject<RunSummary>(row.summary),
    summaryMd: (row.summary_md as string | null) ?? null,
  };
}

/* --------------------------------------------------------------- settings */

export const DEFAULT_SETTINGS: Settings = {
  language: "es",
  profile:
    "QA Automation Engineer con experiencia en automatización de pruebas. Playwright, Selenium, Appium y Cypress. " +
    "TypeScript, JavaScript, Java y Python. Jenkins, Docker, CI/CD, SQL y APIs REST. " +
    "Desarrollo de frameworks de automatización. Conocimiento avanzado de LLMs locales, agentes autónomos, RAG, MCP y tool calling. " +
    "Herramientas de QA asistidas por IA. Reside en España. " +
    "Interés prioritario en puestos remotos, incluyendo empresas internacionales que contraten desde España.",
  positions: [
    "Senior QA Automation Engineer",
    "Senior SDET",
    "Software Development Engineer in Test",
    "QA Automation Lead",
    "AI QA Engineer",
    "AI Test Automation Engineer",
    "Agentic QA Engineer",
    "LLM Evaluation Engineer",
    "AI Quality Engineer",
    "AI Automation Engineer",
    "Test Infrastructure Engineer",
    "Quality Engineering Specialist",
  ],
  locations: ["España", "Europa", "Remoto internacional desde España"],
  desiredSalary: null,
  weights: { technical: 30, location: 20, salary: 20, experience: 15, ai: 15 },
  keywords: ["QA Automation", "SDET", "AI QA", "Test Automation", "Quality Engineering"],
  excludedCompanies: [],
  llmBaseUrl: "http://127.0.0.1:8080/v1",
  llmModel: "qwen4-35b-a3b",
  queries: [
    {
      name: "QA Automation · España · Remoto",
      keywords: "QA Automation",
      location: "España",
      remote: true,
      tpr: "r2592000",
      experience: [3, 4, 5],
    },
    {
      name: "SDET / SDET-in-Test · España",
      keywords: "SDET OR \"Software Development Engineer in Test\"",
      location: "España",
      remote: false,
      tpr: "r2592000",
      experience: [3, 4, 5],
    },
    {
      name: "AI / QA emergente · Remoto",
      keywords: "AI QA OR \"QA Engineer\" AI",
      location: "",
      remote: true,
      tpr: "r2592000",
      experience: [3, 4],
    },
    {
      name: "Test Automation Engineer · España",
      keywords: "Test Automation Engineer",
      location: "España",
      remote: false,
      tpr: "r2592000",
      experience: [3, 4, 5],
    },
  ],
  runIntervalHours: 24,
  schedulerEnabled: false,
  maxJobsPerRun: 40,
  headless: "auto",
  throttleMsMin: 1500,
  throttleMsMax: 3500,
  staleDays: 21,
};

function deepMerge<T>(base: T, patch: unknown): T {
  if (patch === null || patch === undefined) return base;
  if (Array.isArray(base) || Array.isArray(patch)) return patch as T;
  if (typeof base === "object" && typeof patch === "object") {
    const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
    for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
      out[k] = deepMerge((base as Record<string, unknown>)[k] as never, v);
    }
    return out as T;
  }
  return patch as T;
}

export function loadSettings(db: DB): Settings {
  const row = get<{ value: string }>(db, "SELECT value FROM settings WHERE key = 'app'");
  const stored = row ? parseJsonObject<Partial<Settings>>(row.value) : null;
  return deepMerge(DEFAULT_SETTINGS, stored ?? {});
}

export function saveSettings(db: DB, patch: Partial<Settings>): Settings {
  const current = loadSettings(db);
  const next = deepMerge(current, patch);
  const now = new Date().toISOString();
  run(
    db,
    `INSERT INTO settings (key, value, updated_at) VALUES ('app', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    JSON.stringify(next),
    now,
  );
  return next;
}

/* -------------------------------------------------------------- companies */

export function normalizeCompanyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function findOrCreateCompany(db: DB, name: string | null): number | null {
  if (!name || !name.trim()) return null;
  const normalized = normalizeCompanyName(name);
  const existing = get<{ id: number }>(db, "SELECT id FROM companies WHERE normalized_name = ?", normalized);
  if (existing) return existing.id;
  return insert(
    db,
    "INSERT INTO companies (name, normalized_name, created_at) VALUES (?, ?, ?)",
    name.trim(),
    normalized,
    new Date().toISOString(),
  );
}

/* -------------------------------------------------------------------- jobs */

export interface JobUpsert {
  linkedinId: string;
  canonicalUrl: string;
  externalUrl?: string | null;
  title: string;
  companyName?: string | null;
  location?: string | null;
  workMode?: string;
  postedDate?: string | null;
  postedText?: string | null;
  description?: string | null;
  responsibilities?: string[];
  mustHave?: string[];
  niceToHave?: string[];
  technologies?: string[];
  yearsExperience?: string | null;
  languages?: string[];
  contractType?: string | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  salaryPeriod?: string | null;
  benefits?: string[];
  geoConstraints?: string[];
  easyApply?: boolean | null;
  source?: "linkedin" | "manual";
  closed?: boolean;
  contentHash: string;
}

export interface UpsertResult {
  job: Job;
  isNew: boolean;
  changed: boolean;
}

export function upsertJob(db: DB, input: JobUpsert): UpsertResult {
  const now = new Date().toISOString();
  const companyId = findOrCreateCompany(db, input.companyName ?? null);
  const existing = get<Record<string, unknown>>(db, "SELECT * FROM jobs WHERE linkedin_id = ?", input.linkedinId);

  const j = (v: unknown, d: unknown = null) => (v === undefined ? d : v);
  const values = {
    canonical_url: input.canonicalUrl,
    external_url: j(input.externalUrl),
    title: input.title,
    company_name: j(input.companyName),
    company_id: companyId,
    location: j(input.location),
    work_mode: j(input.workMode, "unknown"),
    posted_date: j(input.postedDate),
    posted_text: j(input.postedText),
    description: j(input.description),
    responsibilities: JSON.stringify(j(input.responsibilities, [])),
    must_have: JSON.stringify(j(input.mustHave, [])),
    nice_to_have: JSON.stringify(j(input.niceToHave, [])),
    technologies: JSON.stringify(j(input.technologies, [])),
    years_experience: j(input.yearsExperience),
    languages: JSON.stringify(j(input.languages, [])),
    contract_type: j(input.contractType),
    salary_min: j(input.salaryMin),
    salary_max: j(input.salaryMax),
    salary_currency: j(input.salaryCurrency),
    salary_period: j(input.salaryPeriod),
    benefits: JSON.stringify(j(input.benefits, [])),
    geo_constraints: JSON.stringify(j(input.geoConstraints, [])),
    easy_apply: input.easyApply == null ? null : input.easyApply ? 1 : 0,
    status: input.closed ? "closed" : "active",
  };

  /** Detección de oferta republicada: mismo puesto+empresa+ubicación en otra oferta viva. */
  function findRepublished(excludeId: number, title: string, company: string | null, location: string | null): number | null {
    const dup = get<{ id: number }>(
      db,
      `SELECT id FROM jobs
       WHERE id <> ? AND status = 'active'
         AND lower(title) = lower(?)
         AND ifnull(company_name,'') = ifnull(?, '')
         AND ifnull(location,'') = ifnull(?, '')
       ORDER BY id DESC LIMIT 1`,
      excludeId,
      title,
      company,
      location,
    );
    if (!dup) return null;
    run(db, "UPDATE jobs SET status = 'closed' WHERE id = ?", dup.id);
    return dup.id;
  }

  if (existing) {
    const prev = jobFromRow(existing);
    const changed = prev.contentHash !== input.contentHash;
    let republishedFrom: number | null = prev.republishedFrom;
    if (changed) {
      const found = findRepublished(prev.id, prev.title, prev.companyName, prev.location);
      if (found) republishedFrom = found;
    }
    run(
      db,
      `UPDATE jobs SET
        canonical_url = @canonical_url, external_url = @external_url, title = @title,
        company_name = @company_name, company_id = @company_id, location = @location,
        work_mode = @work_mode, posted_date = @posted_date, posted_text = @posted_text,
        description = @description, responsibilities = @responsibilities, must_have = @must_have,
        nice_to_have = @nice_to_have, technologies = @technologies, years_experience = @years_experience,
        languages = @languages, contract_type = @contract_type, salary_min = @salary_min,
        salary_max = @salary_max, salary_currency = @salary_currency, salary_period = @salary_period,
        benefits = @benefits, geo_constraints = @geo_constraints, easy_apply = @easy_apply,
        status = @status, content_hash = @content_hash, last_seen_at = @now,
        republished_from = @republished_from
      WHERE id = @id`,
      { ...values, id: prev.id, content_hash: input.contentHash, now, republished_from: republishedFrom },
    );
    const row = get<Record<string, unknown>>(db, "SELECT * FROM jobs WHERE id = ?", prev.id);
    return { job: jobFromRow(row!), isNew: false, changed };
  }

  const republishedFromNew = findRepublished(-1, input.title, input.companyName ?? null, input.location ?? null);
  const id = insert(
    db,
    `INSERT INTO jobs (
      linkedin_id, canonical_url, external_url, title, company_name, company_id, location,
      work_mode, posted_date, posted_text, description, responsibilities, must_have, nice_to_have,
      technologies, years_experience, languages, contract_type, salary_min, salary_max,
      salary_currency, salary_period, benefits, geo_constraints, easy_apply, source, status,
      application_status, content_hash, republished_from, first_seen_at, last_seen_at
    ) VALUES (
      @linkedin_id, @canonical_url, @external_url, @title, @company_name, @company_id, @location,
      @work_mode, @posted_date, @posted_text, @description, @responsibilities, @must_have, @nice_to_have,
      @technologies, @years_experience, @languages, @contract_type, @salary_min, @salary_max,
      @salary_currency, @salary_period, @benefits, @geo_constraints, @easy_apply, @source, @status,
      'nueva', @content_hash, @republished_from, @now, @now
    )`,
    {
      ...values,
      linkedin_id: input.linkedinId,
      source: input.source ?? "linkedin",
      content_hash: input.contentHash,
      republished_from: republishedFromNew,
      now,
    },
  );
  const row = get<Record<string, unknown>>(db, "SELECT * FROM jobs WHERE id = ?", id);
  return { job: jobFromRow(row!), isNew: true, changed: true };
}

export interface JobFilters {
  q?: string;
  minScore?: number;
  maxScore?: number;
  minSalary?: number;
  tech?: string;
  location?: string;
  workMode?: string;
  maxAgeDays?: number;
  status?: JobStatus;
  applicationStatus?: ApplicationStatus;
  /** Excluye ofertas cuyo estado de aplicación esté en la lista (p. ej. descartadas). */
  excludeApplicationStatuses?: ApplicationStatus[];
  excludedCompanies?: string[];
  sort?: "score" | "recent" | "salary" | "oldest";
  limit?: number;
  offset?: number;
}

export function listJobs(db: DB, filters: JobFilters = {}): { jobs: JobListItem[]; total: number } {
  const where: string[] = [];
  const params: Record<string, unknown> = {};
  if (filters.q) {
    where.push("(j.title LIKE @q OR j.company_name LIKE @q OR j.location LIKE @q)");
    params.q = `%${filters.q}%`;
  }
  if (filters.workMode) {
    where.push("j.work_mode = @workMode");
    params.workMode = filters.workMode;
  }
  if (filters.status) {
    where.push("j.status = @status");
    params.status = filters.status;
  }
  if (filters.applicationStatus) {
    where.push("j.application_status = @appStatus");
    params.appStatus = filters.applicationStatus;
  }
  if (filters.excludeApplicationStatuses?.length) {
    const ex = filters.excludeApplicationStatuses;
    where.push(`j.application_status NOT IN (${ex.map((_, i) => `@exApp${i}`).join(", ")})`);
    ex.forEach((s, i) => (params[`exApp${i}`] = s));
  }
  if (filters.location) {
    where.push("j.location LIKE @loc");
    params.loc = `%${filters.location}%`;
  }
  if (filters.tech) {
    where.push("j.technologies LIKE @tech");
    params.tech = `%${filters.tech}%`;
  }
  if (filters.minSalary != null) {
    where.push("(j.salary_max >= @minSalary OR j.salary_min >= @minSalary)");
    params.minSalary = filters.minSalary;
  }
  if (filters.maxScore != null) {
    where.push("a.score IS NOT NULL AND a.score <= @maxScore");
    params.maxScore = filters.maxScore;
  }
  if (filters.minScore != null) {
    where.push("a.score IS NOT NULL AND a.score >= @minScore");
    params.minScore = filters.minScore;
  }
  if (filters.maxAgeDays != null) {
    where.push("date(j.first_seen_at) >= date(@cutoff)");
    params.cutoff = new Date(Date.now() - filters.maxAgeDays * 86400_000).toISOString();
  }
  if (filters.excludedCompanies?.length) {
    const names = filters.excludedCompanies.map((c) => normalizeCompanyName(c));
    where.push(`lower(ifnull(j.company_name,'')) NOT IN (${names.map((_, i) => `@ex${i}`).join(", ")})`);
    names.forEach((n, i) => (params[`ex${i}`] = n));
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const baseFrom = `FROM jobs j
    LEFT JOIN analyses a ON a.id = (
      SELECT id FROM analyses WHERE job_id = j.id ORDER BY id DESC LIMIT 1
    )`;

  const total = get<{ n: number }>(db, `SELECT COUNT(*) AS n ${baseFrom} ${whereSql}`, params);
  const countTotal = total?.n ?? 0;

  const order =
    filters.sort === "recent" || !filters.sort
      ? "COALESCE(j.posted_date, j.first_seen_at) DESC"
      : filters.sort === "salary"
        ? "(j.salary_max IS NOT NULL) DESC, COALESCE(j.salary_max, j.salary_min) DESC"
        : filters.sort === "oldest"
          ? "COALESCE(j.posted_date, j.first_seen_at) ASC"
          : "(a.score IS NULL), a.score DESC, COALESCE(j.posted_date, j.first_seen_at) DESC";

  const limit = Math.min(Math.max(filters.limit ?? 100, 1), 500);
  const offset = Math.max(filters.offset ?? 0, 0);

  const rows = all<Record<string, unknown>>(
    db,
    `SELECT j.*, a.score AS score, a.category AS category, a.summary AS analysis_summary ${baseFrom} ${whereSql} ORDER BY ${order} LIMIT @limit OFFSET @offset`,
    { ...params, limit, offset },
  );
  const jobs = rows.map((r) => ({
    ...jobFromRow(r),
    score: r.score == null ? null : Number(r.score),
    category: (r.category as string | null) ?? null,
    analysisSummary: (r.analysis_summary as string | null) ?? null,
  })) as JobListItem[];
  return { jobs, total: countTotal };
}

export function getJobById(db: DB, id: number): Job | undefined {
  const row = get<Record<string, unknown>>(db, "SELECT * FROM jobs WHERE id = ?", id);
  return row ? jobFromRow(row) : undefined;
}

export function getJobByLinkedinId(db: DB, linkedinId: string): Job | undefined {
  const row = get<Record<string, unknown>>(db, "SELECT * FROM jobs WHERE linkedin_id = ?", linkedinId);
  return row ? jobFromRow(row) : undefined;
}

export function setApplicationStatus(db: DB, id: number, status: ApplicationStatus): boolean {
  return run(db, "UPDATE jobs SET application_status = ? WHERE id = ?", status, id).changes > 0;
}

export function setJobStatus(db: DB, id: number, status: JobStatus): boolean {
  return run(db, "UPDATE jobs SET status = ? WHERE id = ?", status, id).changes > 0;
}

export function setAnalysisMeta(db: DB, id: number, analysisHash: string, analyzedAt: string): void {
  run(db, "UPDATE jobs SET analysis_hash = ?, analyzed_at = ? WHERE id = ?", analysisHash, analyzedAt, id);
}

export function markStale(db: DB, days: number): number {
  const cutoff = new Date(Date.now() - days * 86400_000).toISOString();
  return run(db, "UPDATE jobs SET status = 'stale' WHERE status = 'active' AND last_seen_at < ?", cutoff).changes;
}

export function technologyHistory(db: DB, beforeIso: string): Set<string> {
  const rows = all<{ technologies: string }>(
    db,
    "SELECT technologies FROM jobs WHERE first_seen_at < ? AND analyzed_at IS NOT NULL",
    beforeIso,
  );
  const set = new Set<string>();
  for (const r of rows) for (const t of parseJsonArray<string>(r.technologies)) set.add(t);
  return set;
}

/* --------------------------------------------------------------- analyses */

export interface AnalysisInput {
  score: number;
  category: string;
  subscores: Subscores;
  weights: Weights | Record<string, number>;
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
}

export function saveAnalysis(db: DB, jobId: number, input: AnalysisInput): number {
  return insert(
    db,
    `INSERT INTO analyses (
      job_id, score, category, subscores, weights_snapshot, summary, what_they_seek, what_they_offer,
      technologies, meets, gaps, unknowns, discard_reasons, growth, ai_presence, recommendation,
      justification, model, created_at
    ) VALUES (
      @job_id, @score, @category, @subscores, @weights, @summary, @what_they_seek, @what_they_offer,
      @technologies, @meets, @gaps, @unknowns, @discard_reasons, @growth, @ai_presence, @recommendation,
      @justification, @model, @created_at
    )`,
    {
      job_id: jobId,
      score: input.score,
      category: input.category,
      subscores: JSON.stringify(input.subscores),
      weights: JSON.stringify(input.weights),
      summary: input.summary,
      what_they_seek: input.whatTheySeek,
      what_they_offer: input.whatTheyOffer,
      technologies: JSON.stringify(input.technologies),
      meets: JSON.stringify(input.meets),
      gaps: JSON.stringify(input.gaps),
      unknowns: JSON.stringify(input.unknowns),
      discard_reasons: JSON.stringify(input.discardReasons),
      growth: input.growth,
      ai_presence: input.aiPresence,
      recommendation: input.recommendation,
      justification: input.justification,
      model: input.model,
      created_at: new Date().toISOString(),
    },
  );
}

export function latestAnalysis(db: DB, jobId: number): Analysis | undefined {
  const row = get<Record<string, unknown>>(
    db,
    "SELECT * FROM analyses WHERE job_id = ? ORDER BY id DESC LIMIT 1",
    jobId,
  );
  return row ? analysisFromRow(row) : undefined;
}

/* -------------------------------------------------------------------- runs */

export function startRun(db: DB, trigger: RunTrigger, queries: JobQuery[] | null): number {
  return insert(
    db,
    "INSERT INTO runs (started_at, status, trigger, queries, errors) VALUES (?, 'running', ?, ?, '[]')",
    new Date().toISOString(),
    trigger,
    queries ? JSON.stringify(queries) : null,
  );
}

export interface FinishRunInput {
  status: Run["status"];
  discovered: number;
  newJobs: number;
  analyzed: number;
  errors: string[];
  summary: RunSummary | null;
  summaryMd: string | null;
}

export function finishRun(db: DB, id: number, input: FinishRunInput): void {
  run(
    db,
    `UPDATE runs SET finished_at = ?, status = ?, discovered = ?, new_jobs = ?, analyzed = ?,
     errors = ?, summary = ?, summary_md = ? WHERE id = ?`,
    new Date().toISOString(),
    input.status,
    input.discovered,
    input.newJobs,
    input.analyzed,
    JSON.stringify(input.errors),
    input.summary ? JSON.stringify(input.summary) : null,
    input.summaryMd,
    id,
  );
}

export function getRun(db: DB, id: number): Run | undefined {
  const row = get<Record<string, unknown>>(db, "SELECT * FROM runs WHERE id = ?", id);
  return row ? runFromRow(row) : undefined;
}

export function listRuns(db: DB, limit = 20): Run[] {
  return all<Record<string, unknown>>(db, "SELECT * FROM runs ORDER BY id DESC LIMIT ?", limit).map(runFromRow);
}

export function lastFinishedRun(db: DB): Run | undefined {
  const row = get<Record<string, unknown>>(
    db,
    "SELECT * FROM runs WHERE finished_at IS NOT NULL ORDER BY id DESC LIMIT 1",
  );
  return row ? runFromRow(row) : undefined;
}

/**
 * Runs quedadas en 'running' porque su proceso murió (kill del CLI o reinicio
 * del server): se marcan interrumpidas al arrancar, si no el feed se queda
 * pegado en "Recopilando…" para siempre. Si otro proceso está ejecutando una
 * run de verdad, su finishRun pisará el estado al terminar.
 */
export function failOrphanedRuns(db: DB): number {
  return run(db, "UPDATE runs SET status = 'failed' WHERE status = 'running'").changes;
}

/* ------------------------------------------------------------------ market */

export function saveMarketSnapshot(db: DB, stats: MarketStats, narrative: MarketNarrative | null): number {
  return insert(
    db,
    "INSERT INTO market_snapshots (created_at, stats, narrative) VALUES (?, ?, ?)",
    new Date().toISOString(),
    JSON.stringify(stats),
    narrative ? JSON.stringify(narrative) : null,
  );
}

export function latestMarketSnapshot(db: DB):
  | { createdAt: string; stats: MarketStats; narrative: MarketNarrative | null }
  | undefined {
  const row = get<Record<string, unknown>>(
    db,
    "SELECT * FROM market_snapshots ORDER BY id DESC LIMIT 1",
  );
  if (!row) return undefined;
  return {
    createdAt: String(row.created_at),
    stats: JSON.parse(String(row.stats)) as MarketStats,
    narrative: parseJsonObject<MarketNarrative>(row.narrative) ?? null,
  };
}