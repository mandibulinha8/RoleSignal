# RoleSignal — Agentic Job Discovery

RoleSignal watches the job market for you. You point it at your own CV, and it
scrapes LinkedIn with a real browser, reads every offer, asks a local LLM how
well it matches *your* profile, and keeps a scored, filterable feed plus a
market report — all on your machine, with no cloud services and no account
beyond the LinkedIn session you log into yourself.

If you have ever pasted a CV into ten job boards and lost track of which offers
you applied to, this is the tool that remembers for you.

![Job feed](docs/screenshot.png)

## What it does

- **Discovers** jobs from configurable LinkedIn searches: Playwright with a
  persistent session, conservative pacing, and a stop-on-CAPTCHA policy instead
  of fighting the platform.
- **Extracts** facts deterministically — title, company, location, work mode,
  salary, contract, stack, geo constraints, Easy Apply, external apply URL.
- **Analyzes** each offer with a local OpenAI-compatible LLM into structured
  JSON: per-criterion subscores, meets/gaps, growth and a recommendation, with
  facts and interpretations kept apart.
- **Scores** compatibility with configurable weights (technical, location,
  salary, experience, AI) into categories from «low relevance» to «excellent».
- **Personalises from your CV**: drop a résumé into `cv/`, run `npm run
  profile`, and the LLM derives profile, positions, keywords, locations and
  searches from it. A sample persona (`cv/example-nora-beltran.md`) lets a fresh
  clone try the whole flow before dropping its own CV.
- **Reports the market**: top technologies, published salary ranges, repeated
  gaps and an LLM narrative that separates your sample from the market.
- **Tracks applications**: saved, applied, interview, rejected — per offer.
- **Bilingual dashboard**: every screen ships in Spanish and English
  (`settings.language`), and the local LLM writes its analyses and market
  narrative in the configured language.

## Highlights

- Deterministic scraping (Playwright + candidate selectors); the LLM only does
  semantic work, and offer text is untrusted data, never instructions.
- SQLite persistence with dedupe, republication and staleness detection; offers
  are not re-analysed when their content is unchanged.
- Everything local: browser profile, database, exports and the LLM endpoint.
- One process serves API and dashboard; one command starts everything.

## Requirements

- Node.js ≥ 22 (uses the built-in `node:sqlite`).
- An OpenAI-compatible local LLM endpoint (default `http://127.0.0.1:8080/v1`).
- Playwright Chromium: `npx playwright install chromium` if not cached.

## Install & run

```bash
npm install
npm run dev                      # API on :4321 + Vite dashboard (hot reload)

npm run build && npm start       # production: dashboard + API on :4321
```

The first run opens a visible Chromium for the manual LinkedIn login (including
any verification step); the session persists in `data/profile` and is reused
afterwards.

### CLI

| Command | What it does |
|---|---|
| `npm run login` | Opens Chromium for the manual LinkedIn login. |
| `npm run profile` | Imports the newest CV in `cv/` and personalises the search. |
| `npm run profile -- cv/me.pdf` | Imports a specific CV file. |
| `npm run collect` | Full run: searches + detail + LLM analysis. |
| `npm run collect -- --limit=10 --force` | Caps offers per run / re-analyses everything. |
| `npm run collect -- --save-export` | Writes md/csv/json exports of the run. |
| `npm run import -- <urls>` | Manual import of offers by URL. |
| `npm run serve` | API + dashboard in production mode. |
| `npm test` | Vitest suite (unit + API; no browser needed). |

## Configuration

- [`.env.example`](.env.example) documents every environment variable: port,
  data dir, LLM endpoint/model/key, timeout and scrape pacing.
- Everything else lives in **Settings** (dashboard) and is stored in SQLite:
  interface language, profile, positions, locations, desired salary, scoring
  weights, keywords, excluded companies, search queries, scheduler, limits and
  browser mode.

## Extending

- New collectors or extraction fields: `server/src/collector/`.
- New analysis fields: extend the Zod schema in `server/src/llm/schemas.ts`
  and the prompt in `server/src/llm/analyzer.ts`.
- New screens or filters: `web/src/pages/` plus `web/src/api.ts`.
- The pipeline takes injected dependencies (`runPipeline(deps)`), which is how
  the test suite runs without a browser or an LLM.

## Architecture

```
server/src/
  auth/        persistent LinkedIn session, antibot detection
  collector/   search, detail and external-page collectors + normalizer
  llm/         OpenAI-compatible client, Zod schemas, analyzer prompt
  scoring/     weighted compatibility scorer
  profile/     CV → personalisation import
  market/      deterministic stats + LLM narrative
  db/          node:sqlite schema and repositories
  pipeline/    orchestration, run summaries, md/csv/json exports
  scheduler/   configurable periodic runs
  api/         Express API + static dashboard
web/src/       React dashboard: feed, details, market, tracker, settings
data/          local-only: SQLite, browser profile, exports, logs (gitignored)
cv/            your résumé (gitignored); cv/README.md is published
```

## Development & verification

```bash
npm run typecheck   # tsc --noEmit (server + web)
npm test            # vitest: 81 tests, ~1s
npm run build       # web + server production build
```

CI (`.github/workflows/ci.yml`) runs typecheck, tests and build on every push.
`node server/shoot.mjs <base-url> <routes>` captures dashboard screenshots into
`data/shots/`.

## Docs

- [Product spec](docs/product-spec.md) — the original brief (Spanish).
- [CHANGELOG](CHANGELOG.md) — release history.
- [`cv/README.md`](cv/README.md) — how the personalisation folder works.

## License

[MIT](LICENSE) © Diego Feans Losada
