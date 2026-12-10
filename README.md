# Internet Assets for Magicroll AI

Paste a breaking-news script (any Indian language) → the agent finds real visuals live → a deterministic rule engine checks rights → you get the visuals it would use, each with a label, a credit line and a "Why?" trace.

**Status: Level 3 built.** Nothing is mocked: a source that fails or has no key is shown as skipped/failed.

## Run
```bash
cp .env.example .env   # add GEMINI_API_KEY (and EXA / YOUTUBE keys for the incident track)
npm install
npm start              # http://localhost:3000
npm test               # rule-engine + dedupe + Exa-classification tests
```
Check `/api/health` before a demo (pings every source + Neon). Embed mode: `/?embed=1`. Deep link: `/?run=<run_id>`.

## How rights are decided
- 🟢 **Free to use**: CC0 / public domain / official release on `*.gov.in`, `*.nic.in`, `pib.gov.in`
- 🔵 **Free with credit**: CC BY, CC BY-SA, YouTube Creative Commons
- 🟡 **Needs review**: CC NC/ND, every social post (link + credit only, never downloaded), incident visuals with no date
- ✕ **Rejected** with a code: `OLD_EVENT · UNRELATED · NO_CLEAR_OWNER · UNKNOWN_LICENCE · ALL_RIGHTS_RESERVED · AGENCY_OR_STOCK · OTHER_CHANNEL · BRAND_OWNED · WATERMARK · LIKELY_AI · DUPLICATE`

`src/rules.ts` is pure TypeScript and is the only place a label is created. The LLM (vision check on the top 5 images) can only downgrade or reject (`applyVision`).

## Pipeline (each step writes to `run.trace`)
Understand (LLM) → Search (Openverse, Wikimedia Commons, Exa, YouTube CC in parallel, 8 s timeout, 1 retry) → Normalise + dedupe → Rights check (rules) → Verify (dates + vision) → Rank (relevance 50 / rights 30 / recency 10 / clarity 10) → Output.

## API
- `POST /api/v1/assets` `{ script, language?, max_items?, plant_old? }` → full JSON (`schema_version: "1.0"`)
- `GET /api/v1/runs/:id/status` live stepper · `GET /api/v1/runs` history (last 20) · `GET /api/v1/runs/:id`
- `POST /api/v1/runs/:id/approve` `{ ids, approver }` records who approved which 🟡 and when
- `GET /api/v1/runs/:id/magicroll_assets.json` integration contract (unapproved 🟡 held back) · `/export.csv` · `/audit.md` · `/audit.html` (print to PDF)
- `GET /api/health`

## Keys (`.env`, gitignored)
`GEMINI_API_KEY` (or `ANTHROPIC_API_KEY`) · `EXA_API_KEY` · `YOUTUBE_API_KEY` · optional `FLICKR_API_KEY`, `SLACK_WEBHOOK_URL` · `DATABASE_URL` (Neon Postgres for run history; local JSON is always written too).
LLM model: `gemini-flash-lite-latest` with automatic fallback to other Gemini models when one is overloaded.

## GTM pack
See [`gtm/`](gtm/README.md): company, personas, four dials, pricing hypothesis, 30/60/90, metrics, risks, 2-minute demo script, judge Q&A, submission note.

## Known limits
- Without Exa/YouTube keys the incident track is empty; the UI says so honestly. YouTube CC was verified live on 10 Dec 2026 (key valid; videos confirmed `creativeCommon` via `videos.list`). On real same-day incidents it returned 0 CC videos in the incident window, which the UI shows as ok / 0 results, not as a failure.
- Exa returned no X/Instagram/Facebook posts for today's incidents (YouTube + Telegram only).
- Gemini can throttle bursts (back-off + model fallback built in); space demo runs ~30 s apart.
- Wikimedia Commons may rate-limit shared/cloud IPs (shown as "rate-limited (429)").
- Vision runs on the top 5 images only; other images are ranked by a text heuristic and a weak-match floor.
- Openverse gives no capture date, so dates for context visuals are "unknown" (they are not time-sensitive).
- Rights labels are indicative, not legal advice. A human editor reviews every visual before publishing.
