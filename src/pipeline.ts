import { config, llmProvider, todayIST } from "./config.js";
import { HttpError } from "./http.js";
import { searchCommons } from "./sources/commons.js";
import { searchOpenverse } from "./sources/openverse.js";
import type { Run } from "./trace.js";
import type { Candidate, QuerySpec, SourceHealth, SourceStatus, Understanding } from "./types.js";
import { understand } from "./understand.js";

export const DISCLAIMER = "Rights labels are indicative, not legal advice. A human editor reviews every visual before publishing.";

export interface AssetsResult {
  schema_version: "1.0";
  level: 1;
  run_id: string;
  generated_at: string;
  story: { summary: string; what: string | null; where: string | null; when: string | null; language: string; language_code: string; people: string[]; orgs: string[] };
  script_lines: Understanding["lines"];
  queries: { incident: QuerySpec[]; context: QuerySpec[] };
  visuals: VisualOut[];
  rejected: never[]; // rule engine ships in Level 2; nothing is rejected (or labelled) yet
  sources: SourceHealth[];
  candidates_found: number;
  notes: string[];
  disclaimer: string;
  run: { total_ms: number | null; llm: Run["llm"]; steps: Run["steps"] };
}

export interface VisualOut {
  id: string;
  kind: Candidate["kind"];
  track: Candidate["track"];
  label: null; // Level 2 fills this; Level 1 never pretends
  label_status: "pending_rights_engine";
  use_mode: null;
  title: string;
  description: string | null;
  preview_url: string | null;
  media_url: string | null;
  source_url: string;
  platform: string;
  owner: string | null;
  posted_at: string | null;
  posted_at_basis: Candidate["posted_at_basis"];
  licence_raw: string | null;
  licence_url: string | null;
  credit_line: null;
  script_line_id: number | null;
  found_via: Candidate["found_via"];
  approved_by: null;
  approved_at: null;
  trace: Candidate["trace"];
}

const statusOf = (e: unknown): { status: SourceStatus; note: string } => {
  if (e instanceof HttpError) {
    if (e.kind === "timeout") return { status: "timeout", note: e.message };
    if (e.kind === "rate_limited") return { status: "rate_limited", note: "HTTP 429: source is rate-limiting this server's IP" };
    return { status: "error", note: e.message };
  }
  return { status: "error", note: (e as Error)?.message ?? String(e) };
};

type Searcher = (q: QuerySpec) => Promise<{ items: Candidate[]; ms: number; cached: boolean }>;

/** Image libraries match strictly: if a query returns nothing, retry with fewer words (max 2 extra calls). */
function withBroadening(fn: Searcher): Searcher {
  return async (q) => {
    const w = q.q.split(/\s+/).filter(Boolean);
    const tries = [...new Set([q.q, ...(w.length > 3 ? [w.slice(0, 3).join(" ")] : []), ...(w.length > 2 ? [w.slice(0, 2).join(" ")] : [])])];
    let r = await fn(q);
    for (const t of tries.slice(1)) {
      if (r.items.length) break;
      r = await fn({ ...q, q: t });
      for (const it of r.items) it.trace.push({ t: 0, step: "search", msg: `query "${q.q}" returned nothing; broadened to "${t}"` });
    }
    return r;
  };
}

/** Run one source over several queries in parallel; fold the outcome into a single health chip. */
async function runSource(run: Run, name: string, fn: Searcher, queries: QuerySpec[]): Promise<Candidate[][]> {
  const t0 = Date.now();
  const settled = await Promise.allSettled(queries.map((q) => fn(q)));
  const ok = settled.filter((s): s is PromiseFulfilledResult<Awaited<ReturnType<Searcher>>> => s.status === "fulfilled");
  const bad = settled.filter((s): s is PromiseRejectedResult => s.status === "rejected");
  const lists = ok.map((s) => s.value.items);
  const count = lists.reduce((n, l) => n + l.length, 0);
  const ms = Date.now() - t0;
  const cached = ok.length > 0 && ok.every((s) => s.value.cached);
  let health: SourceHealth;
  if (ok.length === 0) {
    const { status, note } = statusOf(bad[0]?.reason);
    health = { name, track: "context", status, count: 0, ms, note };
  } else {
    health = {
      name,
      track: "context",
      status: "ok",
      count,
      ms,
      note: bad.length ? `${bad.length}/${queries.length} queries failed (${statusOf(bad[0]?.reason).note})` : cached ? "served from 10-min cache" : null,
      cached,
    };
  }
  run.addSource(health);
  return lists;
}

function skipped(run: Run, name: string, track: SourceHealth["track"], note: string): void {
  run.addSource({ name, track, status: "skipped", count: 0, ms: 0, note });
}

const normUrl = (u: string) => u.replace(/^https?:\/\//, "").replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();

export async function runPipeline(run: Run, input: { script: string; language?: string; max_items: number }): Promise<AssetsResult> {
  if (!llmProvider()) throw new Error("No LLM key configured. Add GEMINI_API_KEY (or ANTHROPIC_API_KEY) to .env");

  // 1. Understand
  const story = await run.step("understand", () => understand(run, input.script, input.language));

  // 2. Search (both tracks in parallel; failed sources are skipped and shown as skipped, never mocked)
  const contextQs = story.context_queries.slice(0, 3); // Level 1: keep anonymous API quotas safe
  const lists = await run.step("search", async () => {
    // Incident-track sources (Exa, YouTube) arrive in Level 2. Be explicit about why they are absent.
    skipped(run, "Exa", "incident", config.exaKey ? "key present; connector ships in Level 2" : "skipped: no EXA_API_KEY");
    skipped(run, "YouTube (CC)", "incident", config.youtubeKey ? "key present; connector ships in Level 2" : "skipped: no YOUTUBE_API_KEY");
    const [ov, wc] = await Promise.all([
      runSource(run, "Openverse", withBroadening(searchOpenverse), contextQs),
      runSource(run, "Wikimedia Commons", withBroadening(searchCommons), contextQs),
    ]);
    return [...ov, ...wc];
  });

  // 3. Normalise + dedupe (by landing page, then by preview image). Interleave so no single query floods the list.
  const seen = new Map<string, Candidate>();
  const ordered: Candidate[] = [];
  const maxLen = Math.max(0, ...lists.map((l) => l.length));
  let dupes = 0;
  for (let i = 0; i < maxLen; i++) {
    for (const l of lists) {
      const c = l[i];
      if (!c) continue;
      const keys = [normUrl(c.source_url), c.preview_url ? normUrl(c.preview_url) : ""].filter(Boolean);
      const hit = keys.map((k) => seen.get(k)).find(Boolean);
      if (hit) {
        dupes++;
        hit.trace.push({ t: Date.now() - run.startedAt, step: "search", msg: `also found via ${c.found_via.source} for "${c.found_via.query}" (duplicate merged)` });
        continue;
      }
      keys.forEach((k) => seen.set(k, c));
      c.trace.push({
        t: Date.now() - run.startedAt,
        step: "search",
        msg: `found via ${c.found_via.source} for query "${c.found_via.query}"${c.found_via.line_id ? ` (script line ${c.found_via.line_id})` : ""}`,
      });
      c.trace.push({
        t: Date.now() - run.startedAt,
        step: "search",
        msg: `source reported licence: ${c.licence_raw ? `"${c.licence_raw}"` : "none"}; owner: ${c.owner ? `"${c.owner}"` : "unknown"}; date: ${c.posted_at ?? "unknown"}`,
      });
      c.trace.push({ t: Date.now() - run.startedAt, step: "rights", msg: "rights engine not built yet (Level 2): this visual is NOT labelled and must not be used as-is" });
      ordered.push(c);
    }
  }
  run.event("search", `${ordered.length + dupes} raw candidates → ${ordered.length} unique (${dupes} duplicates merged)`);

  // 4-5. Rights check + verify arrive in Levels 2/3: say so on the stepper instead of faking progress.
  run.skipStep("rights", "Level 2: rule engine not built yet");
  run.skipStep("verify", "Level 3: date + vision checks not built yet");

  // 7. Output
  const result = await run.step("final", async (): Promise<AssetsResult> => {
    const picked = ordered.slice(0, input.max_items);
    const notes: string[] = [
      "Level 1 (fetch only): visuals are NOT yet rights-labelled, rejected or ranked. Do not publish from this list.",
    ];
    if (picked.length === 0) notes.push("No candidates were returned by any live source. See source health for why.");
    return {
      schema_version: "1.0",
      level: 1,
      run_id: run.run_id,
      generated_at: new Date().toISOString(),
      story: {
        summary: story.summary_en,
        what: story.what,
        where: story.where,
        when: story.when,
        language: story.language,
        language_code: story.language_code,
        people: story.people,
        orgs: story.orgs,
      },
      script_lines: story.lines,
      queries: { incident: story.incident_queries, context: story.context_queries },
      visuals: picked.map(
        (c): VisualOut => ({
          id: c.id,
          kind: c.kind,
          track: c.track,
          label: null,
          label_status: "pending_rights_engine",
          use_mode: null,
          title: c.title,
          description: c.description,
          preview_url: c.preview_url,
          media_url: c.media_url,
          source_url: c.source_url,
          platform: c.platform,
          owner: c.owner,
          posted_at: c.posted_at,
          posted_at_basis: c.posted_at_basis,
          licence_raw: c.licence_raw,
          licence_url: c.licence_url,
          credit_line: null,
          script_line_id: c.script_line_id,
          found_via: c.found_via,
          approved_by: null,
          approved_at: null,
          trace: c.trace,
        }),
      ),
      rejected: [],
      sources: run.sources,
      candidates_found: ordered.length,
      notes,
      disclaimer: DISCLAIMER,
      run: { total_ms: null, llm: run.llm, steps: run.steps },
    };
  });
  result.run.total_ms = Date.now() - run.startedAt;
  run.event("final", `run complete for ${todayIST()}: ${result.visuals.length} visuals shown of ${ordered.length} unique candidates`);
  return result;
}
