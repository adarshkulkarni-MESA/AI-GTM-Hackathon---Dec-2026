# Internet Assets for Magicroll AI

Paste a breaking-news script (any Indian language) → the agent finds real visuals live → checks rights → returns the visuals it would use, each with a reason.

**Status: Level 1 (fetch).** Understand (LLM) + Openverse + Wikimedia Commons + cards + run trace + live stepper.
Rights labels, rejections and ranking arrive in Level 2/3. Until then every card is shown as **Unlabelled**. Nothing is mocked; a failed source is shown as failed.

## Run
```bash
cp .env.example .env   # add GEMINI_API_KEY
npm install
npm start              # http://localhost:3000
```
Check `/api/health` before a demo. Embed mode: `/?embed=1`.

## API
`POST /api/v1/assets` `{ "script": "...", "language"?: "Hindi", "max_items"?: 12 }` → JSON (`schema_version: "1.0"`).
`GET /api/v1/runs/:id/status` (live stepper) · `GET /api/v1/runs` (history) · `GET /api/health`.

Rights labels are indicative, not legal advice. A human editor reviews every visual before publishing.
