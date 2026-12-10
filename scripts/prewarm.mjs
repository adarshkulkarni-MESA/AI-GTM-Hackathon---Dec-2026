#!/usr/bin/env node
// Pre-warm before judging / a live demo.
//   node scripts/prewarm.mjs https://magicroll-internet-assets.vercel.app
// 1. wakes the serverless function and the Neon database (GET /api/health)
// 2. runs your demo scripts once so the result is cached for 60 min
//    (POST /api/v1/assets without "refresh"; the demo then answers instantly)
// Scripts: any *.json files in a folder given as the 2nd argument, each shaped like
//   {"script": "...", "language": "Hindi", "max_items": 12}
// Defaults to the repo's gtm/sample_script_sources.md scripts if no folder is given.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const base = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const dir = process.argv[3];

const t0 = Date.now();
const h = await fetch(`${base}/api/health`).then((r) => r.json()).catch((e) => ({ error: String(e) }));
if (h.error) { console.error("health failed:", h.error); process.exit(1); }
const down = (h.sources || []).filter((s) => s.status !== "ok");
console.log(`health ok in ${Date.now() - t0} ms · LLM ${h.llm_provider}${h.llm_fallback ? " (+" + h.llm_fallback + " fallback)" : ""}`);
for (const s of h.sources || []) console.log(`  ${s.status === "ok" ? "✅" : "⚠"} ${s.name} ${s.note || ""}`);
if (down.length) console.log(`  (${down.length} source(s) not ok — the app will show them as skipped)`);

if (!dir) { console.log("No scripts folder given: warm-up done (function + database awake)."); process.exit(0); }

for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
  const body = JSON.parse(readFileSync(join(dir, f), "utf8"));
  delete body.refresh; delete body.plant_old; // cache key includes plant_old; warm the plain demo run
  const t = Date.now();
  const r = await fetch(`${base}/api/v1/assets`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  console.log(`${r.ok ? "✅" : "❌"} ${f}  ${((Date.now() - t) / 1000).toFixed(1)} s  kept=${j.visuals?.length ?? "?"}${j.cache ? " (served from cache)" : ""}`);
  await new Promise((res) => setTimeout(res, 15000)); // be kind to the LLM rate limit
}
console.log("Pre-warm done. Results are cached for 60 minutes (same script + options + IST day).");
