import { mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { AssetsResult } from "./pipeline.js";
import type { RunSnapshot } from "./types.js";

// Run history: last 20 runs as local JSON files (data/runs/<run_id>.json). Gitignored.
const DIR = join(process.cwd(), "data", "runs");
const KEEP = 20;

export interface StoredRun {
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

export function saveRun(s: StoredRun): void {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(join(DIR, `${s.snapshot.run_id}.json`), JSON.stringify(s));
  const files = readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => ({ f, t: statSync(join(DIR, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  for (const old of files.slice(KEEP)) unlinkSync(join(DIR, old.f));
}

export function loadRun(id: string): StoredRun | null {
  if (!/^[\w-]{6,64}$/.test(id)) return null;
  const p = join(DIR, `${id}.json`);
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as StoredRun) : null;
}

export function listRuns(): RunSummary[] {
  if (!existsSync(DIR)) return [];
  return readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      try {
        const s = JSON.parse(readFileSync(join(DIR, f), "utf8")) as StoredRun;
        return {
          run_id: s.snapshot.run_id,
          started_at: s.snapshot.started_at,
          total_ms: s.snapshot.total_ms,
          status: s.snapshot.status,
          story: s.result?.story.summary ?? s.script.slice(0, 120),
          language: s.result?.story.language ?? null,
          shown: s.result?.visuals.length ?? 0,
          found: s.result?.candidates_found ?? 0,
          sources_ok: s.snapshot.sources.filter((x) => x.status === "ok").length,
          sources_total: s.snapshot.sources.length,
        } satisfies RunSummary;
      } catch {
        return null;
      }
    })
    .filter((x): x is RunSummary => x !== null)
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
    .slice(0, KEEP);
}
