import { neon } from "@neondatabase/serverless";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config.js";
import type { AssetsResult } from "./pipeline.js";
import type { RunSnapshot } from "./types.js";

// Run history. Local JSON (last 20, data/runs/*.json) is always written; Neon Postgres is written too when
// DATABASE_URL is set, and is preferred for reads. A Neon failure never fails a run.
const DIR = join(process.cwd(), "data", "runs");
const KEEP = 20;
const sql = config.databaseUrl ? neon(config.databaseUrl) : null;

export interface StoredRun {
  cache_key?: string;
  saved_at?: string;
  snapshot: RunSnapshot;
  result: AssetsResult | null;
  script: string;
}
export interface RunSummary {
  run_id: string;
  started_at: string;
  total_ms: number | null;
  status: RunSnapshot["status"];
  story: string;
  language: string | null;
  shown: number;
  found: number;
  sources_ok: number;
  sources_total: number;
}

export const dbStatus = { enabled: !!sql, lastError: null as string | null };

const summarise = (s: StoredRun): RunSummary => ({
  run_id: s.snapshot.run_id,
  started_at: s.snapshot.started_at,
  total_ms: s.snapshot.total_ms,
  status: s.snapshot.status,
  story: s.result?.story.summary ?? s.script.slice(0, 120),
  language: s.result?.story.language ?? null,
  shown: s.result?.visuals.length ?? 0,
  found: s.result?.stats.candidates_found ?? 0,
  sources_ok: s.snapshot.sources.filter((x) => x.status === "ok").length,
  sources_total: s.snapshot.sources.length,
});

function saveLocal(s: StoredRun): void {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(join(DIR, `${s.snapshot.run_id}.json`), JSON.stringify(s));
  const files = readdirSync(DIR).filter((f) => f.endsWith(".json")).map((f) => ({ f, t: statSync(join(DIR, f)).mtimeMs })).sort((a, b) => b.t - a.t);
  for (const old of files.slice(KEEP)) unlinkSync(join(DIR, old.f));
}
const loadLocal = (id: string): StoredRun | null => {
  const p = join(DIR, `${id}.json`);
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as StoredRun) : null;
};

/** Mid-run snapshot for the live stepper on serverless hosts (no shared memory between instances). Never overwrites a finished run. */
let schemaReady: Promise<void> | null = null;
const ensureSchema = (): Promise<void> => (sql ? (schemaReady ??= sql`ALTER TABLE runs ADD COLUMN IF NOT EXISTS cache_key text`.then(() => undefined).catch(() => undefined)) : Promise.resolve());

export async function saveProgress(s: StoredRun): Promise<void> {
  if (!sql) return;
  try {
    await sql`INSERT INTO runs (run_id, script, snapshot, result) VALUES (${s.snapshot.run_id}, ${s.script}, ${JSON.stringify(s.snapshot)}::jsonb, NULL)
              ON CONFLICT (run_id) DO UPDATE SET snapshot = EXCLUDED.snapshot WHERE runs.result IS NULL`;
  } catch { /* progress is best-effort */ }
}

export async function saveRun(s: StoredRun): Promise<void> {
  s.saved_at = new Date().toISOString();
  try { saveLocal(s); } catch { /* read-only filesystem on serverless hosts; Neon is the store there */ }
  if (!sql) return;
  try {
    await ensureSchema();
    await sql`INSERT INTO runs (run_id, script, snapshot, result, cache_key) VALUES (${s.snapshot.run_id}, ${s.script}, ${JSON.stringify(s.snapshot)}::jsonb, ${s.result ? JSON.stringify(s.result) : null}::jsonb, ${s.cache_key ?? null})
              ON CONFLICT (run_id) DO UPDATE SET snapshot = EXCLUDED.snapshot, result = EXCLUDED.result, cache_key = COALESCE(EXCLUDED.cache_key, runs.cache_key)`;
    dbStatus.lastError = null;
  } catch (e) {
    dbStatus.lastError = e instanceof Error ? e.message : String(e);
    console.warn("Neon save failed (local copy kept):", dbStatus.lastError);
  }
}

export async function loadRun(id: string): Promise<StoredRun | null> {
  if (!/^[\w-]{6,64}$/.test(id)) return null;
  if (sql) {
    try {
      const rows = (await sql`SELECT script, snapshot, result FROM runs WHERE run_id = ${id}`) as { script: string; snapshot: RunSnapshot; result: AssetsResult | null }[];
      if (rows[0]) return { script: rows[0].script, snapshot: rows[0].snapshot, result: rows[0].result };
    } catch (e) {
      dbStatus.lastError = e instanceof Error ? e.message : String(e);
    }
  }
  try { return loadLocal(id); } catch { return null; }
}

export async function listRuns(): Promise<RunSummary[]> {
  if (sql) {
    try {
      const rows = (await sql`SELECT script, snapshot, result FROM runs ORDER BY created_at DESC LIMIT ${KEEP}`) as { script: string; snapshot: RunSnapshot; result: AssetsResult | null }[];
      return rows.map((r) => summarise({ script: r.script, snapshot: r.snapshot, result: r.result }));
    } catch (e) {
      dbStatus.lastError = e instanceof Error ? e.message : String(e);
    }
  }
  if (!existsSync(DIR)) return [];
  try {
  return readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      try {
        return summarise(JSON.parse(readFileSync(join(DIR, f), "utf8")) as StoredRun);
      } catch {
        return null;
      }
    })
    .filter((x): x is RunSummary => x !== null)
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
    .slice(0, KEEP);
  } catch { return []; }
}

/** A finished run for the same script + options, newer than maxAgeMin. Used to answer repeat requests instantly (and spend no API quota). */
export async function findCached(key: string, maxAgeMin: number): Promise<{ run: StoredRun; age_s: number } | null> {
  if (sql) {
    try {
      await ensureSchema();
      const rows = (await sql`SELECT script, snapshot, result, cache_key, extract(epoch from (now() - created_at))::int AS age FROM runs
                              WHERE cache_key = ${key} AND result IS NOT NULL AND created_at > now() - make_interval(mins => ${maxAgeMin}) ORDER BY created_at DESC LIMIT 1`) as { script: string; snapshot: RunSnapshot; result: AssetsResult; cache_key: string; age: number }[];
      if (rows[0]) return { run: { script: rows[0].script, snapshot: rows[0].snapshot, result: rows[0].result, cache_key: key }, age_s: rows[0].age };
    } catch (e) {
      dbStatus.lastError = e instanceof Error ? e.message : String(e);
    }
  }
  try {
    if (!existsSync(DIR)) return null;
    for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
      const r = JSON.parse(readFileSync(join(DIR, f), "utf8")) as StoredRun;
      const ageS = r.saved_at ? (Date.now() - new Date(r.saved_at).getTime()) / 1000 : Infinity;
      if (r.cache_key === key && r.result && ageS <= maxAgeMin * 60) return { run: r, age_s: Math.round(ageS) };
    }
  } catch { /* no local cache */ }
  return null;
}
