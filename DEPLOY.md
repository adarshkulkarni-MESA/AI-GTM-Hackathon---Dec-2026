# Live deployment: Vercel (current)
**https://magicroll-internet-assets.vercel.app**: the project is linked to this repo; every push to `claude/nifty-euler-6nz14i` redeploys production. Env vars (Vercel → Settings → Environment Variables, names must match exactly): `GEMINI_API_KEY`, `EXA_API_KEY`, `YOUTUBE_API_KEY`, `DATABASE_URL`; optional `ANTHROPIC_API_KEY` (LLM failover), `FLICKR_API_KEY` (adds Flickr CC), `SLACK_WEBHOOK_URL`.

## Before judging (reliability checklist)
1. **Gemini free tier is about 500 requests/day per model**, roughly 60-80 runs. It ran out during testing on 10 Dec 2026 (HTTP 429 `GenerateRequestsPerDayPerProjectPerModel`, resets about 24 h after the first call). Fix one of: enable billing on the Gemini project in Google AI Studio (a run costs well under ₹1), create a new key in a **new** Google project, or add `ANTHROPIC_API_KEY` so the app fails over (path untested live).
2. Run `node scripts/prewarm.mjs https://magicroll-internet-assets.vercel.app <folder-of-script-json>`: wakes the function and Neon, prints source health, and caches your demo scripts for 60 minutes (identical script + options + IST day).
3. Open `/api/health`; every source should say ok. Rehearse with *Plant old image* in the same state you will demo (the cache key includes it).

# Alternative: Replit (public URL)

1. replit.com → **Create Repl → Import from GitHub** → paste this repo's URL, branch `claude/nifty-euler-6nz14i`.
2. Open **Secrets** (padlock icon) and add these (copy the values from your own notes; never commit them):
   - `GEMINI_API_KEY`
   - `EXA_API_KEY`
   - `YOUTUBE_API_KEY`
   - `DATABASE_URL` (Neon connection string; optional, local JSON is used if empty)
3. Click **Run** (runs `npm start`, port 3000). The Webview URL is your live demo link.
4. Check `<your-url>/api/health`: Openverse, Commons, Gemini, Exa, YouTube and Neon should all say ok.
5. Paste a script (or click a sample chip). A run takes ~7–30 s.
6. For a permanent URL, click **Deploy → Autoscale/Reserved VM**, and use the same Secrets.

Tips
- Use a **Reserved VM** (or keep the Repl open) so live runs are not interrupted.
- Gemini free tier throttles bursts: leave ~30 s between demo runs.

# Or on your laptop (~5 min)
```bash
git clone <repo-url> && cd <repo> && git checkout claude/nifty-euler-6nz14i
npm ci
cp .env.example .env   # paste your keys
npm start              # http://localhost:3000
```
Needs Node 22+.
