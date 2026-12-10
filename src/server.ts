import express from "express";
import { join } from "node:path";
import { config, llmProvider, todayIST } from "./config.js";
import { fetchJson } from "./http.js";
import { runPipeline, type AssetsResult } from "./pipeline.js";
import { listRuns, loadRun, saveRun } from "./store.js";
import { Run } from "./trace.js";

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(join(process.cwd(), "public")));

const live = new Map<string, Run>(); // in-flight + just-finished runs, for the live stepper

/**
 * POST /api/v1/assets  { script, language?, max_items?, run_id? }
 * The UI calls this same endpoint. It may pass its own run_id so it can poll
 * GET /api/v1/runs/:id/status for the live stepper while this request is open.
 */
app.post("/api/v1/assets", async (req, res) => {
  const { script, language, max_items, run_id } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof script !== "string" || script.trim().length < 20) {
    res.status(400).json({ error: "bad_request", message: "`script` (string, at least 20 characters) is required" });
    return;
  }
  if (script.length > 8000) {
    res.status(400).json({ error: "bad_request", message: "`script` is limited to 8000 characters" });
    return;
  }
  const max = Math.min(40, Math.max(1, Number.isFinite(Number(max_items)) ? Number(max_items) : 12));
  const run = new Run(typeof run_id === "string" ? run_id : undefined);
  live.set(run.run_id, run);
  let result: AssetsResult | null = null;
  try {
    result = await runPipeline(run, { script, language: typeof language === "string" ? language : undefined, max_items: max });
    run.finish();
    result.run.total_ms = run.snapshot().total_ms;
    saveRun({ snapshot: run.snapshot(), result, script });
    res.json(result);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    run.finish(msg);
    saveRun({ snapshot: run.snapshot(), result: null, script });
    res.status(502).json({ error: "run_failed", message: msg, run_id: run.run_id, snapshot: run.snapshot() });
  } finally {
    setTimeout(() => live.delete(run.run_id), 5 * 60 * 1000).unref();
  }
});

app.get("/api/v1/runs/:id/status", (req, res) => {
  const r = live.get(req.params.id);
  if (r) res.json(r.snapshot());
  else {
    const s = loadRun(req.params.id);
    s ? res.json(s.snapshot) : res.status(404).json({ error: "not_found" });
  }
});

app.get("/api/v1/runs", (_req, res) => res.json({ runs: listRuns() }));
app.get("/api/v1/runs/:id", (req, res) => {
  const s = loadRun(req.params.id);
  s ? res.json(s) : res.status(404).json({ error: "not_found" });
});

/** Which keys are live, and does each source actually answer right now? Run before the demo. */
app.get("/api/health", async (_req, res) => {
  const probe = async (name: string, fn: () => Promise<unknown>, needsKey: string | null = null) => {
    const t0 = Date.now();
    if (needsKey) return { name, status: "skipped", note: `no ${needsKey}`, ms: 0 };
    try {
      await fn();
      return { name, status: "ok", note: null, ms: Date.now() - t0 };
    } catch (e) {
      const err = e as { kind?: string; message?: string };
      return { name, status: err.kind === "rate_limited" ? "rate_limited" : err.kind === "timeout" ? "timeout" : "error", note: err.message ?? String(e), ms: Date.now() - t0 };
    }
  };
  const results = await Promise.all([
    probe("Openverse", () => fetchJson("https://api.openverse.org/v1/images/?q=test&page_size=1")),
    probe("Wikimedia Commons", () => fetchJson("https://commons.wikimedia.org/w/api.php?action=query&format=json&meta=siteinfo")),
    probe("LLM (Gemini)", () => fetchJson("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": config.geminiKey! } }), config.geminiKey ? null : "GEMINI_API_KEY"),
    probe("Exa", async () => undefined, config.exaKey ? null : "EXA_API_KEY"),
    probe("YouTube Data API", async () => undefined, config.youtubeKey ? null : "YOUTUBE_API_KEY"),
  ]);
  res.json({
    today_ist: todayIST(),
    llm_provider: llmProvider(),
    keys: { gemini: !!config.geminiKey, anthropic: !!config.anthropicKey, exa: !!config.exaKey, youtube: !!config.youtubeKey, flickr: !!config.flickrKey, slack: !!config.slackWebhook },
    sources: results,
    note: "Exa and YouTube are only key-checked until their connectors ship in Level 2.",
  });
});

app.listen(config.port, () => console.log(`Internet Assets listening on http://localhost:${config.port}  (LLM: ${llmProvider() ?? "NONE: set GEMINI_API_KEY"})`));
