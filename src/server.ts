import express from "express";
import { join } from "node:path";
import { config, llmProvider, llmProviders, todayIST } from "./config.js";
import { auditHtml, auditMarkdown, csv, magicrollContract, notifySlack } from "./exports.js";
import { fetchJson } from "./http.js";
import { runPipeline, type AssetsResult } from "./pipeline.js";
import { createHash } from "node:crypto";
import { checkRights } from "./checker.js";
import { dbStatus, findCached, listRuns, loadRun, saveProgress, saveRun } from "./store.js";
import { Run } from "./trace.js";

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(join(process.cwd(), "public")));

const live = new Map<string, Run>(); // in-flight + just-finished runs, for the live stepper

/**
 * POST /api/v1/assets  { script, language?, max_items?, run_id?, plant_old? }
 * The UI calls this same endpoint. It may pass its own run_id so it can poll
 * GET /api/v1/runs/:id/status for the live stepper while this request is open.
 */
app.post("/api/v1/assets", async (req, res) => {
  const { script, language, max_items, run_id, plant_old, refresh } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof script !== "string" || script.trim().length < 20) {
    res.status(400).json({ error: "bad_request", message: "`script` (string, at least 20 characters) is required" });
    return;
  }
  if (script.length > 8000) {
    res.status(400).json({ error: "bad_request", message: "`script` is limited to 8000 characters" });
    return;
  }
  const max = Math.min(40, Math.max(1, Number.isFinite(Number(max_items)) ? Number(max_items) : 16));
  // Cache by script hash: the same script + options within 60 minutes (same IST day) is answered from the stored run.
  // It costs no API quota and takes ~1 s, which makes demos and judging reliable. Send {"refresh": true} to force a fresh run.
  const cacheKey = createHash("sha256").update(JSON.stringify({ s: script.trim(), l: typeof language === "string" ? language : null, m: max, p: plant_old === true, d: todayIST() })).digest("hex");
  if (refresh !== true) {
    const hit = await findCached(cacheKey, 60);
    if (hit?.run.result) {
      const mins = Math.max(1, Math.round(hit.age_s / 60));
      const r = { ...hit.run.result, cache: { hit: true as const, source_run_id: hit.run.snapshot.run_id, age_s: hit.age_s }, notes: [`Served from cache: this exact script was run ${mins} min ago (run ${hit.run.snapshot.run_id}). Send "refresh": true to run it again live.`, ...hit.run.result.notes] };
      return void res.json(r);
    }
  }
  const run = new Run(typeof run_id === "string" ? run_id : undefined);
  live.set(run.run_id, run);
  // Serverless: a status poll may hit another instance, so mirror progress into Neon while this request is open.
  const ticker = process.env.VERCEL ? setInterval(() => void saveProgress({ snapshot: run.snapshot(), result: null, script }), 1200) : null;
  try {
    const result: AssetsResult = await runPipeline(run, { script, language: typeof language === "string" ? language : undefined, max_items: max, plant_old: plant_old === true });
    run.finish();
    result.run.total_ms = run.snapshot().total_ms;
    await saveRun({ snapshot: run.snapshot(), result, script, cache_key: cacheKey });
    void notifySlack(result, `${req.protocol}://${req.get("host")}/?run=${run.run_id}`);
    res.json(result);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    run.finish(msg);
    await saveRun({ snapshot: run.snapshot(), result: null, script });
    res.status(502).json({ error: "run_failed", message: msg, run_id: run.run_id, snapshot: run.snapshot() });
  } finally {
    if (ticker) clearInterval(ticker);
    setTimeout(() => live.delete(run.run_id), 5 * 60 * 1000).unref();
  }
});

app.post("/api/v1/check", (req, res) => {
  const r = checkRights(req.body ?? {});
  res.status(r.ok ? 200 : 400).json(r);
});

app.get("/api/v1/runs/:id/status", async (req, res) => {
  const r = live.get(req.params.id!);
  if (r) return void res.json(r.snapshot());
  const s = await loadRun(req.params.id!);
  s ? res.json(s.snapshot) : res.status(404).json({ error: "not_found" });
});
app.get("/api/v1/runs", async (_req, res) => res.json({ runs: await listRuns() }));
app.get("/api/v1/runs/:id", async (req, res) => {
  const s = await loadRun(req.params.id!);
  s ? res.json(s) : res.status(404).json({ error: "not_found" });
});

/** Record who approved which 🟡 items, and when. Audit-trail critical; the trace on each visual gets a line too. */
app.post("/api/v1/runs/:id/approve", async (req, res) => {
  const { ids, approver } = (req.body ?? {}) as { ids?: unknown; approver?: unknown };
  const name = typeof approver === "string" ? approver.trim().slice(0, 80) : "";
  if (!name) return void res.status(400).json({ error: "bad_request", message: "`approver` (your name) is required" });
  if (!Array.isArray(ids) || !ids.length) return void res.status(400).json({ error: "bad_request", message: "`ids` must be a non-empty array" });
  const s = await loadRun(req.params.id!);
  if (!s?.result) return void res.status(404).json({ error: "not_found" });
  const at = new Date().toISOString();
  const done: string[] = [];
  for (const v of s.result.visuals) {
    if (v.label === "yellow" && ids.includes(v.id) && !v.approved_by) {
      v.approved_by = name;
      v.approved_at = at;
      v.trace.push({ t: Date.now() - new Date(s.snapshot.started_at).getTime(), step: "final", msg: `approved by ${name} at ${at}` });
      done.push(v.id);
    }
  }
  await saveRun(s);
  res.json({ approved: done, approver: name, approved_at: at });
});

const withRun = (fn: (s: NonNullable<Awaited<ReturnType<typeof loadRun>>> & { result: AssetsResult }, res: express.Response) => void): express.RequestHandler => async (req, res) => {
  const s = await loadRun(req.params.id!);
  if (!s?.result) return void res.status(404).json({ error: "not_found" });
  fn(s as never, res);
};
app.get("/api/v1/runs/:id/magicroll_assets.json", withRun((s, res) => {
  res.setHeader("Content-Disposition", 'attachment; filename="magicroll_assets.json"');
  res.json(magicrollContract(s.result));
}));
app.get("/api/v1/runs/:id/export.csv", withRun((s, res) => {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="internet_assets.csv"');
  res.send(csv(s.result));
}));
app.get("/api/v1/runs/:id/audit.md", withRun((s, res) => {
  res.setHeader("Content-Type", "text/markdown; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="audit_report.md"');
  res.send(auditMarkdown(s.result, s.snapshot, s.script));
}));
app.get("/api/v1/runs/:id/audit.html", withRun((s, res) => {
  res.type("html").send(auditHtml(auditMarkdown(s.result, s.snapshot, s.script)));
}));

/** Which keys are live, and does each source actually answer right now? Run before the demo. */
app.get("/api/health", async (_req, res) => {
  const probe = async (name: string, fn: () => Promise<unknown>, needsKey: string | null = null) => {
    const t0 = Date.now();
    if (needsKey) return { name, status: "skipped", note: `no ${needsKey}`, ms: 0 };
    try {
      await fn();
      return { name, status: "ok", note: null as string | null, ms: Date.now() - t0 };
    } catch (e) {
      const err = e as { kind?: string; message?: string };
      return { name, status: err.kind === "rate_limited" ? "rate_limited" : err.kind === "timeout" ? "timeout" : "error", note: err.message ?? String(e), ms: Date.now() - t0 };
    }
  };
  const results = await Promise.all([
    probe("Openverse", () => fetchJson("https://api.openverse.org/v1/images/?q=test&page_size=1")),
    probe("Wikimedia Commons", () => fetchJson("https://commons.wikimedia.org/w/api.php?action=query&format=json&meta=siteinfo")),
    probe("LLM (Gemini)", () => fetchJson("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": config.geminiKey! } }), config.geminiKey ? null : "GEMINI_API_KEY"),
    probe("Exa", () => fetchJson("https://api.exa.ai/search", { method: "POST", headers: { "x-api-key": config.exaKey! }, body: { query: "india news", numResults: 1 } }), config.exaKey ? null : "EXA_API_KEY"),
    probe("YouTube Data API", () => fetchJson(`https://www.googleapis.com/youtube/v3/i18nLanguages?part=snippet&key=${config.youtubeKey}`), config.youtubeKey ? null : "YOUTUBE_API_KEY"),
    probe("Flickr", () => fetchJson(`https://api.flickr.com/services/rest/?method=flickr.test.echo&format=json&nojsoncallback=1&api_key=${config.flickrKey}`), config.flickrKey ? null : "FLICKR_API_KEY"),
    probe("Neon database", async () => { const r = await listRuns(); void r; if (dbStatus.lastError) throw new Error(dbStatus.lastError); }, config.databaseUrl ? null : "DATABASE_URL (using local JSON)"),
  ]);
  res.json({
    today_ist: todayIST(),
    llm_provider: llmProvider(),
    llm_fallback: llmProviders()[1] ?? null,
    keys: { gemini: !!config.geminiKey, anthropic: !!config.anthropicKey, exa: !!config.exaKey, youtube: !!config.youtubeKey, flickr: !!config.flickrKey, slack: !!config.slackWebhook, database: !!config.databaseUrl },
    sources: results,
  });
});

export default app;
if (!process.env.VERCEL) app.listen(config.port, () => console.log(`Internet Assets listening on http://localhost:${config.port}  (LLM: ${llmProvider() ?? "NONE: set GEMINI_API_KEY"}; DB: ${config.databaseUrl ? "Neon" : "local JSON"})`));
