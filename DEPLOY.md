# Deploy in ~10 minutes (Replit, public URL)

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
- Wikimedia Commons may rate-limit shared cloud IPs; the source-health strip will say so honestly.
- Gemini free tier throttles bursts: leave ~30 s between demo runs.

# Or on your laptop (~5 min)
```bash
git clone <repo-url> && cd <repo> && git checkout claude/nifty-euler-6nz14i
npm ci
cp .env.example .env   # paste your keys
npm start              # http://localhost:3000
```
Needs Node 22+.
