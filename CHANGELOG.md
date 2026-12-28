# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Example persona (`cv/example-nora-beltran.md`): a fictional CV shipped with
  the repo so a fresh clone can try the whole profile + collection flow before
  dropping a real résumé into `cv/`.
- Bilingual dashboard (Spanish / English): `settings.language` drives every
  label, status, category and date format; the local LLM writes its job
  analyses and the market narrative in the configured language.

## [1.0.0] — 2026-12-28

First public release, renamed from its internal «LinkedIn Job Scout» prototype.

### Added

- Persistent LinkedIn session: manual visible login with verification step,
  antibot detection (stop, never evade) and session reuse across runs.
- Configurable job discovery with Playwright: paginated searches with age and
  seniority filters, detail extraction, external apply-page enrichment and
  conservative pacing between navigations.
- Deterministic job normalizer: salary ranges and currency, work mode, geo
  constraints, tech stack, contract type and section splitting.
- Local LLM analysis (OpenAI-compatible): structured JSON with per-criterion
  subscores, meets/gaps/unknowns, growth and recommendation; JSON repair round
  and Zod validation; offer text treated as untrusted data.
- Weighted compatibility scorer with configurable weights and five categories.
- CV-driven personalisation: `cv/` folder, `npm run profile` CLI and the
  «Import CV» button in Settings derive profile, positions, keywords,
  locations and searches from the résumé via the local LLM.
- SQLite persistence (`node:sqlite`): dedupe by LinkedIn id / canonical URL /
  company+position, republication tracking, staleness detection, run history
  and application status.
- Market intelligence: deterministic statistics (technologies, QA tools, AI
  signals, salary ranges, gaps) plus an LLM narrative.
- Application tracker: per-offer states — new, saved, pending-to-apply,
  applied, interview, rejected, discarded and offer received.
- React + Vite dashboard: feed with filters and stats, job details, market,
  tracker and settings; served by the same process as the API in production.
- Configurable scheduler and REST API; CLI with login / profile / collect /
  import / serve commands.
- Run summaries exportable as Markdown, CSV and JSON.
- GitHub Actions CI: typecheck, tests and build on every push.

[1.0.0]: https://github.com/mandibulinha8/RoleSignal/releases/tag/v1.0.0
