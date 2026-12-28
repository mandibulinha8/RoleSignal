/** Esquema SQLite (migraciones idempotentes). */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL UNIQUE,
  linkedin_url TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  linkedin_id TEXT NOT NULL UNIQUE,
  canonical_url TEXT NOT NULL,
  external_url TEXT,
  title TEXT NOT NULL,
  company_name TEXT,
  company_id INTEGER REFERENCES companies(id),
  location TEXT,
  work_mode TEXT NOT NULL DEFAULT 'unknown',
  posted_date TEXT,
  posted_text TEXT,
  description TEXT,
  responsibilities TEXT NOT NULL DEFAULT '[]',
  must_have TEXT NOT NULL DEFAULT '[]',
  nice_to_have TEXT NOT NULL DEFAULT '[]',
  technologies TEXT NOT NULL DEFAULT '[]',
  years_experience TEXT,
  languages TEXT NOT NULL DEFAULT '[]',
  contract_type TEXT,
  salary_min INTEGER,
  salary_max INTEGER,
  salary_currency TEXT,
  salary_period TEXT,
  benefits TEXT NOT NULL DEFAULT '[]',
  geo_constraints TEXT NOT NULL DEFAULT '[]',
  easy_apply INTEGER,
  source TEXT NOT NULL DEFAULT 'linkedin',
  status TEXT NOT NULL DEFAULT 'active',
  application_status TEXT NOT NULL DEFAULT 'nueva',
  content_hash TEXT NOT NULL,
  analysis_hash TEXT,
  republished_from INTEGER REFERENCES jobs(id),
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  analyzed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_jobs_title ON jobs(title);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_first_seen ON jobs(first_seen_at);
CREATE INDEX IF NOT EXISTS idx_jobs_company ON jobs(company_name);

CREATE TABLE IF NOT EXISTS analyses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  category TEXT NOT NULL,
  subscores TEXT NOT NULL,
  weights_snapshot TEXT NOT NULL,
  summary TEXT,
  what_they_seek TEXT,
  what_they_offer TEXT,
  technologies TEXT NOT NULL DEFAULT '[]',
  meets TEXT NOT NULL DEFAULT '[]',
  gaps TEXT NOT NULL DEFAULT '[]',
  unknowns TEXT NOT NULL DEFAULT '[]',
  discard_reasons TEXT NOT NULL DEFAULT '[]',
  growth TEXT,
  ai_presence TEXT,
  recommendation TEXT,
  justification TEXT,
  model TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_analyses_job ON analyses(job_id);
CREATE INDEX IF NOT EXISTS idx_analyses_score ON analyses(score);

CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  trigger TEXT NOT NULL,
  queries TEXT,
  discovered INTEGER NOT NULL DEFAULT 0,
  new_jobs INTEGER NOT NULL DEFAULT 0,
  analyzed INTEGER NOT NULL DEFAULT 0,
  errors TEXT NOT NULL DEFAULT '[]',
  summary TEXT,
  summary_md TEXT
);

CREATE INDEX IF NOT EXISTS idx_runs_started ON runs(started_at);

CREATE TABLE IF NOT EXISTS market_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  stats TEXT NOT NULL,
  narrative TEXT
);
`;