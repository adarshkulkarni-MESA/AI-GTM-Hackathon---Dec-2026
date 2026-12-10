import { config, llmProvider, todayIST } from "./config.js";
import { HttpError } from "./http.js";
import { draftPermissionRequests, type PermissionRequest } from "./permission.js";
import { placeMismatch, score } from "./rank.js";
import { screenIncidentItems } from "./relevance.js";
import { applyVision, CONTEXT_MIN_RELEVANCE, creditLine, decide, LABEL_EMOJI, LABEL_NAME } from "./rules.js";
import { searchCommons } from "./sources/commons.js";
import { searchExa } from "./sources/exa.js";
import { searchFlickr } from "./sources/flickr.js";
import { searchOpenverse } from "./sources/openverse.js";
import { searchYouTube, searchYouTubeLinks } from "./sources/youtube.js";
import type { Run } from "./trace.js";
import type { Candidate, Decision, Evidence, LlmStats, QuerySpec, ReasonCode, SourceHealth, SourceStatus, StepState, Understanding } from "./types.js";
import { understand } from "./understand.js";
import { visionCheckBatch } from "./vision.js";

export const DISCLAIMER = "Rights labels are indicative, not legal advice. A human editor reviews every visual before publishing.";

export interface VisualOut {
  id: string;
  kind: Candidate["kind"];
  track: Candidate["track"];
  label: "green" | "blue" | "yellow";
  label_name: string;
  use_mode: "download" | "link_only";
  title: string;
  description: string | null;
  ai_description: string | null;
  preview_url: string | null;
  media_url: string | null;
  source_url: string;
  platform: string;
  owner: string | null;
  posted_at: string | null;
  posted_at_basis: Candidate["posted_at_basis"];
  licence_raw: string | null;
  credit_line: string;
  reason: string;
  rule: string;
  script_line_id: number | null;
  rank: number;
  scores: NonNullable<Candidate["scores"]>;
  planted: boolean;
  approved_by: string | null;
  approved_at: string | null;
  trace: Candidate["trace"];
}
export interface RejectedOut {
  id: string;
  title: string;
  source_url: string;
  preview_url: string | null;
  platform: string;
  owner: string | null;
  reason_code: ReasonCode;
  explanation: string;
  planted: boolean;
  trace: Candidate["trace"];
}
export interface Stats {
  candidates_found: number; // raw, before dedupe
  unique: number;
  kept: number; // ready + needs review
  ready: number;
  needs_review: number;
  rejected: number;
  rejected_by_reason: Partial<Record<ReasonCode, number>>;
  safe_pct: number; // % of the kept list that is green or blue
  incident_ready: number;
}
export interface AssetsResult {
  schema_version: "1.0";
  run_id: string;
  generated_at: string;
  story: { summary: string; what: string | null; where: string | null; when: string | null; incident_date: string | null; incident_date_assumed: boolean; language: string; language_code: string; people: string[]; orgs: string[] };
  script_lines: Understanding["lines"];
  queries: { incident: QuerySpec[]; context: QuerySpec[] };
  visuals: VisualOut[];
  rejected: RejectedOut[];
  evidence: Evidence[];
  permission_requests: PermissionRequest[]; // drafted only when no 🟢/🔵 incident visual exists
  cache?: { hit: true; source_run_id: string; age_s: number };
  sources: SourceHealth[];
  stats: Stats;
  notes: string[];
  disclaimer: string;
  run: { total_ms: number | null; llm: LlmStats; steps: StepState[] };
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
async function runSource(run: Run, name: string, track: SourceHealth["track"], fn: Searcher, queries: QuerySpec[]): Promise<Candidate[][]> {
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
    health = { name, track, status, count: 0, ms, note };
  } else {
    health = { name, track, status: "ok", count, ms, note: bad.length ? `${bad.length}/${queries.length} queries failed (${statusOf(bad[0]?.reason).note})` : cached ? "served from 10-min cache" : null, cached };
  }
  run.addSource(health);
  return lists;
}

/** Dedupe key. The query string is part of identity (Commons pages are /w/index.php?curid=N); only tracking params are dropped. */
export const normUrl = (u: string): string => {
  try {
    const x = new URL(u);
    [...x.searchParams.keys()].filter((k) => /^(utm_|fbclid|gclid|igshid|ref$)/i.test(k)).forEach((k) => x.searchParams.delete(k));
    x.searchParams.sort();
    return (x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/+$/, "") + x.search).toLowerCase();
  } catch {
    return u.toLowerCase();
  }
};
const now = (run: Run) => Date.now() - run.startedAt;

/** A clearly-labelled TEST item (never real) so the demo can show OLD_EVENT rejection on demand. */
function plantedOldImage(story: Understanding, incidentDate: string): Candidate {
  const d = new Date(`${incidentDate}T00:00:00+05:30`);
  d.setFullYear(d.getFullYear() - 3);
  return {
    id: "planted_old_1",
    kind: "image",
    track: "incident",
    preview_url: null,
    media_url: null,
    source_url: "https://example.org/planted-test-item",
    platform: "PLANTED TEST ITEM",
    owner: "Test Photographer",
    posted_at: d.toISOString(),
    posted_at_basis: "published",
    licence_raw: "CC BY 4.0",
    licence_url: null,
    title: `[TEST] Photo of an older fire${story.where ? ` near ${story.where}` : ""}, reposted as if new`,
    description: "Synthetic test item planted by the demo toggle. It is not a real photo.",
    width: null,
    height: null,
    found_via: { source: "Demo plant", query: "(planted)", line_id: 1 },
    script_line_id: 1,
    trace: [{ t: 0, step: "search", msg: "PLANTED TEST ITEM injected by the demo toggle to prove old images are caught" }],
    planted: true,
  };
}

export async function runPipeline(run: Run, input: { script: string; language?: string; max_items: number; plant_old?: boolean }): Promise<AssetsResult> {
  if (!llmProvider()) throw new Error("No LLM key configured. Add GEMINI_API_KEY (or ANTHROPIC_API_KEY) to .env");

  // 1. UNDERSTAND
  const story = await run.step("understand", () => understand(run, input.script, input.language));
  // The product is for same-day news: an incident date more than 2 days back (or in the future) is treated as a mis-read.
  const today = todayIST();
  const floor = todayIST(new Date(Date.now() - 2 * 86400000));
  let incidentDate = story.incident_date;
  if (incidentDate && (incidentDate < floor || incidentDate > today)) {
    run.event("understand", `incident date ${incidentDate} is outside the same-day window (${floor}..${today}); treating it as a mis-read and assuming today`);
    incidentDate = null;
    story.incident_date = null;
  }
  const incidentDateAssumed = !incidentDate;
  incidentDate = incidentDate ?? today;
  if (incidentDateAssumed) run.event("understand", `script gave no usable incident date; assuming today (${incidentDate} IST)`);

  // 2. SEARCH (both tracks in parallel; a failed source is skipped and shown, never mocked)
  const evidence: Evidence[] = [];
  const lists = await run.step("search", async () => {
    const ctxQs = story.context_queries.slice(0, 3);
    const jobs: Promise<Candidate[][]>[] = [
      runSource(run, "Openverse", "context", withBroadening(searchOpenverse), ctxQs),
      runSource(run, "Wikimedia Commons", "context", withBroadening(searchCommons), ctxQs),
    ];
    if (config.exaKey) {
      jobs.push(
        (async () => {
          const t0 = Date.now();
          try {
            const r = await searchExa(story);
            evidence.push(...r.evidence);
            run.addSource({ name: "Exa", track: "incident", status: "ok", count: r.cands.length, ms: Date.now() - t0, note: `${r.evidence.length} same-day articles kept as evidence only` });
            return [r.cands];
          } catch (e) {
            const { status, note } = statusOf(e);
            run.addSource({ name: "Exa", track: "incident", status, count: 0, ms: Date.now() - t0, note });
            return [];
          }
        })(),
      );
    } else run.addSource({ name: "Exa", track: "incident", status: "skipped", count: 0, ms: 0, note: "skipped: no EXA_API_KEY" });
    if (config.youtubeKey) {
      // Quota: every search costs 100 units of the default 10,000/day, so each run spends 3 searches (300 units).
      const inc = story.incident_queries.slice(0, 1);
      const ctx = story.context_queries.slice(0, 1);
      jobs.push(
        runSource(run, "YouTube (CC)", "incident", (q) => searchYouTube(q, "incident", incidentDate), inc),
        runSource(run, "YouTube (CC) context", "context", (q) => searchYouTube(q, "context"), ctx),
        runSource(run, "YouTube (any licence, link-only)", "incident", (q) => searchYouTubeLinks(q, incidentDate), inc),
      );
    } else run.addSource({ name: "YouTube (CC)", track: "incident", status: "skipped", count: 0, ms: 0, note: "skipped: no YOUTUBE_API_KEY" });
    if (config.flickrKey) {
      jobs.push(
        runSource(run, "Flickr (CC)", "incident", (q) => searchFlickr(q, "incident", incidentDate), story.incident_queries.slice(0, 1)),
        runSource(run, "Flickr (CC) context", "context", withBroadening((q) => searchFlickr(q, "context")), ctxQs.slice(0, 2)),
      );
    } else run.addSource({ name: "Flickr (CC)", track: "context", status: "skipped", count: 0, ms: 0, note: "skipped: no FLICKR_API_KEY" });
    return (await Promise.all(jobs)).flat();
  });

  // 3. NORMALISE + DEDUPE (landing page, then preview image). Interleave so no single query floods the list.
  const seen = new Map<string, Candidate>();
  const unique: Candidate[] = [];
  const dupes: { dup: Candidate; of: Candidate }[] = [];
  const maxLen = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < maxLen; i++) {
    for (const l of lists) {
      const c = l[i];
      if (!c) continue;
      const keys = [normUrl(c.source_url), c.preview_url ? normUrl(c.preview_url) : "", c.owner && c.kind === "image" ? `t:${c.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()}|${c.owner.toLowerCase()}` : ""].filter(Boolean);
      const hit = keys.map((k) => seen.get(k)).find(Boolean);
      if (hit) {
        dupes.push({ dup: c, of: hit });
        hit.trace.push({ t: now(run), step: "search", msg: `also found via ${c.found_via.source} for "${c.found_via.query}" (duplicate merged)` });
        continue;
      }
      keys.forEach((k) => seen.set(k, c));
      c.trace.unshift({ t: now(run), step: "search", msg: `found via ${c.found_via.source} for "${c.found_via.query}"${c.found_via.line_id ? ` (script line ${c.found_via.line_id})` : ""}` });
      c.trace.push({ t: now(run), step: "search", msg: `source reported → licence: ${c.licence_raw ? `"${c.licence_raw}"` : "none"} · owner: ${c.owner ? `"${c.owner}"` : "unknown"} · date: ${c.posted_at ?? "unknown"}` });
      unique.push(c);
    }
  }
  if (input.plant_old) unique.push(plantedOldImage(story, incidentDate));
  const rawCount = unique.length + dupes.length;
  run.event("search", `${rawCount} raw candidates → ${unique.length} unique (${dupes.length} duplicates merged)${input.plant_old ? " · includes 1 planted test item" : ""}`);

  // 4. RIGHTS CHECK: deterministic rule engine. Only this step can create a label.
  await run.step("rights", async () => {
    for (const c of unique) {
      const d = decide(c, { incidentDate, incidentDateAssumed });
      c.decision = d;
      c.trace.push({
        t: now(run),
        step: "rights",
        msg: d.reject ? `rule ${d.rule} → REJECTED ${d.reject}: ${d.reason}` : `rule ${d.rule} → ${LABEL_EMOJI[d.label!]} ${LABEL_NAME[d.label!]}: ${d.reason}`,
      });
      c.scores = score(c, story);
      // Weak text match from the image/video libraries: not worth a vision call, and not shown as usable.
      if (!d.reject && !c.planted && /^(Openverse|Wikimedia|YouTube)/.test(c.found_via.source) && c.kind !== "social_link" && c.scores.relevance < 0.2) {
        c.decision = { label: null, reject: "UNRELATED", rule: "V0", reason: `Text match to the script is too weak (${c.scores.relevance.toFixed(2)}): neither the title nor the description reflects the query "${c.found_via.query}".`, use_mode: null, credit_line: null };
        c.trace.push({ t: now(run), step: "rights", msg: `${c.decision.reason} → REJECTED UNRELATED` });
      }
      const pm = placeMismatch(c, story);
      if (pm && !c.decision!.reject) c.trace.push({ t: now(run), step: "rights", msg: `place mismatch: the item names ${pm}, the story is in ${story.where}; ranked lower` });
    }
  });

  // 5. VERIFY: vision on EVERY item that makes the shortlist (not just the top few). It can only downgrade or reject.
  // Shortlist = best-ranked survivors (max 3 per owner) with a preview image: max_items + 6, so rejections can be backfilled.
  let shortlisted = 0;
  let survivingBefore = 0;
  await run.step("verify", async () => {
    const pool = unique.filter((c) => !c.decision!.reject && !c.planted && c.preview_url).sort((a, b) => b.scores!.rank - a.scores!.rank);
    survivingBefore = unique.filter((c) => !c.decision!.reject && !c.planted).length;
    const perOwnerCap = new Map<string, number>();
    const shortlist = pool
      .filter((c) => {
        const k = (c.owner ?? c.id).toLowerCase();
        const n = (perOwnerCap.get(k) ?? 0) + 1;
        perOwnerCap.set(k, n);
        return n <= 3;
      })
      .slice(0, Math.min(30, input.max_items + 6));
    shortlisted = shortlist.length;
    const batches: Candidate[][] = [];
    for (let i = 0; i < shortlist.length; i += 8) batches.push(shortlist.slice(i, i + 8));
    run.event("verify", `vision check on ${shortlist.length} shortlisted items in ${batches.length} batch(es) (${survivingBefore} survived the rights check)`);
    // Reject-only relevance screen for web/social-link items (Exa, YouTube links), in parallel with the vision calls.
    const webItems = unique.filter((c) => (c.found_via.source === "Exa" || (c.found_via.source === "YouTube" && c.kind === "social_link")) && !c.decision!.reject);
    // Same-day articles are screened too: only those that actually report this incident count as corroboration (and as permission-request targets).
    const evAsItems = evidence.map((e, i) => ({ id: `ev_${i}`, platform: e.domain, owner: e.domain, title: e.title, description: null, posted_at: e.published }) as unknown as Candidate);
    const [batchResults, screen] = await Promise.all([Promise.all(batches.map((b) => visionCheckBatch(run, b, story))), screenIncidentItems(run, story, [...webItems, ...evAsItems])]);
    if (screen) {
      const keep = evidence.filter((_, i) => screen.get(`ev_${i}`)?.relevant);
      if (keep.length !== evidence.length) run.event("verify", `evidence screen: kept ${keep.length} of ${evidence.length} same-day articles that actually report this incident`);
      evidence.splice(0, evidence.length, ...keep);
    }
    const results = new Map<string, { v: import("./types.js").Vision | null; why: string | null }>();
    for (const m of batchResults) for (const [k, v] of m) results.set(k, v);
    for (const c of webItems) {
      const r = screen?.get(c.id);
      if (!screen && !c.planted && (c.scores?.relevance ?? 0) < 0.4) {
        // Could not verify relevance and the text match is weak: do not show it.
        c.decision = { label: null, reject: "UNRELATED", rule: "V5b", reason: `Relevance could not be verified (screen unavailable) and the text match to this story is only ${(c.scores?.relevance ?? 0).toFixed(2)}.`, use_mode: null, credit_line: null };
        c.trace.push({ t: now(run), step: "verify", msg: "relevance screen unavailable and text relevance < 0.4 → REJECTED UNRELATED" });
      } else if (!screen) {
        // Could not verify relevance: web results can never stay above "needs review".
        if (c.decision!.label === "green") {
          c.decision = { ...c.decision!, label: "yellow", rule: `${c.decision!.rule}+V5`, reason: `${c.decision!.reason} Downgraded to Needs review: relevance to this incident could not be verified.` };
          c.trace.push({ t: now(run), step: "verify", msg: "relevance screen unavailable → downgraded to Needs review" });
        }
      } else if (!r || !r.relevant) {
        const why = r?.reason || "not judged relevant to this incident";
        c.decision = { label: null, reject: "UNRELATED", rule: "V5", reason: `Relevance screen: ${why}`, use_mode: null, credit_line: null };
        c.trace.push({ t: now(run), step: "verify", msg: `relevance screen: ${why} → REJECTED UNRELATED` });
      } else c.trace.push({ t: now(run), step: "verify", msg: `relevance screen: relevant (${r.reason})` });
    }
    for (const c of shortlist) {
      if (c.decision!.reject) continue;
      const { v, why } = results.get(c.id) ?? { v: null, why: "no vision result" };
      if (!v) {
        // Vision could not run on this item: it may stay in the list, but never as a ready (green/blue) item.
        c.vision_note = why;
        const before = c.decision!;
        // Context visuals are only kept on a strong text match when the image itself could not be checked.
        if (c.track === "context" && !c.planted && (c.scores?.relevance ?? 0) < CONTEXT_MIN_RELEVANCE) {
          c.decision = { label: null, reject: "UNRELATED", rule: "V9b", reason: `The image could not be checked (${why}) and the text match to this story is only ${(c.scores?.relevance ?? 0).toFixed(2)}, so it is not shown.`, use_mode: null, credit_line: null };
          c.trace.push({ t: now(run), step: "verify", msg: `vision check could not run (${why}) and text relevance is below ${CONTEXT_MIN_RELEVANCE} → REJECTED UNRELATED` });
          continue;
        }
        if (before.label && before.label !== "yellow") {
          c.decision = { ...before, label: "yellow", rule: `${before.rule}+V9`, reason: `${before.reason} Downgraded to Needs review: the image could not be checked (${why}).`, use_mode: "link_only", credit_line: creditLine(c, "yellow") };
        }
        c.trace.push({ t: now(run), step: "verify", msg: `vision check could not run (${why}) → Needs review; the editor must eyeball it` });
        continue;
      }
      c.vision = v;
      const before = c.decision!;
      const after: Decision = applyVision(c, before, v);
      c.decision = after;
      c.trace.push({
        t: now(run),
        step: "verify",
        msg: after.reject
          ? `vision: ${after.reason} → REJECTED ${after.reject}`
          : `vision: relevance ${v.relevance.toFixed(2)}, clarity ${v.clarity}/5, ${v.watermark ? "watermark" : "no watermark"}, ${v.likely_ai ? "AI signals" : "no AI signals"}${after.label !== before.label ? ` → downgraded to ${LABEL_NAME[after.label!]}` : " → kept"}`,
      });
    }
    for (const c of unique) c.scores = score(c, story);
  });

  // 6-7. RANK + OUTPUT
  const result = await run.step("final", async (): Promise<AssetsResult> => {
    // Only items that went through the vision check (or had it attempted) are listed, plus link-only posts with no preview image.
    const checked = (c: Candidate) => !!c.vision || !!c.vision_note || (c.kind === "social_link" && !c.preview_url) || !!c.planted;
    const kept = unique.filter((c) => !c.decision!.reject && checked(c)).sort((a, b) => b.scores!.rank - a.scores!.rank);
    const rejected = unique.filter((c) => c.decision!.reject);
    // Diversity: at most 3 visuals per owner so one photographer's burst of near-identical shots cannot fill the list.
    const perOwner = new Map<string, number>();
    const picked = kept.filter((c) => {
      const k = (c.owner ?? c.id).toLowerCase();
      const n = (perOwner.get(k) ?? 0) + 1;
      perOwner.set(k, n);
      return n <= 3;
    }).slice(0, input.max_items);
    picked.forEach((c, i) => c.trace.push({ t: now(run), step: "final", msg: `kept (rank ${i + 1} · score ${c.scores!.rank.toFixed(2)} = relevance ${c.scores!.relevance} ×50% + rights ${c.scores!.rights} ×30% + recency ${c.scores!.recency} ×10% + clarity ${c.scores!.clarity} ×10%)` }));
    const byReason: Stats["rejected_by_reason"] = {};
    for (const c of rejected) byReason[c.decision!.reject!] = (byReason[c.decision!.reject!] ?? 0) + 1;
    if (dupes.length) byReason.DUPLICATE = dupes.length;
    const ready = picked.filter((c) => c.decision!.label !== "yellow").length;
    const rejectedOut: RejectedOut[] = [
      ...rejected.map((c) => ({ id: c.id, title: c.title, source_url: c.source_url, preview_url: c.preview_url, platform: c.platform, owner: c.owner, reason_code: c.decision!.reject!, explanation: c.decision!.reason, planted: !!c.planted, trace: c.trace })),
      ...dupes.slice(0, 20).map(({ dup, of }): RejectedOut => ({ id: dup.id, title: dup.title, source_url: dup.source_url, preview_url: dup.preview_url, platform: dup.platform, owner: dup.owner, reason_code: "DUPLICATE", explanation: `Same visual as ${of.id} (${of.title}); kept once.`, planted: false, trace: dup.trace })),
    ];
    const incidentReady = picked.filter((c) => c.track === "incident" && c.decision!.label !== "yellow").length;
    const notes: string[] = [];
    notes.push(`Vision-checked ${shortlisted} shortlisted items (of ${survivingBefore} that passed the rights check); lower-ranked items were not shown.`);
    if (!incidentReady) notes.push("No openly licensed incident visuals exist yet. Showing official link-only sources + context visuals.");
    if (config.exaKey && evidence.length === 0) notes.push("No same-day article found by Exa that corroborates this incident. Treat the story as unverified.");
    if (!picked.length) notes.push("No usable visuals survived the rights check. See Rejected for why, and source health for missing sources.");
    const stats: Stats = {
      candidates_found: rawCount,
      unique: unique.length,
      kept: picked.length,
      ready,
      needs_review: picked.length - ready,
      rejected: rejectedOut.length,
      rejected_by_reason: byReason,
      safe_pct: picked.length ? Math.round((ready / picked.length) * 100) : 0,
      incident_ready: incidentReady,
    };
    return {
      schema_version: "1.0",
      run_id: run.run_id,
      generated_at: new Date().toISOString(),
      story: { summary: story.summary_en, what: story.what, where: story.where, when: story.when, incident_date: incidentDate, incident_date_assumed: incidentDateAssumed, language: story.language, language_code: story.language_code, people: story.people, orgs: story.orgs },
      script_lines: story.lines,
      queries: { incident: story.incident_queries, context: story.context_queries },
      visuals: picked.map((c): VisualOut => ({
        id: c.id,
        kind: c.kind,
        track: c.track,
        label: c.decision!.label!,
        label_name: LABEL_NAME[c.decision!.label!],
        use_mode: c.decision!.use_mode ?? "link_only",
        title: c.title,
        description: c.description,
        ai_description: c.vision?.description ?? null,
        preview_url: c.preview_url,
        media_url: c.decision!.use_mode === "link_only" ? null : c.media_url,
        source_url: c.source_url,
        platform: c.platform,
        owner: c.owner,
        posted_at: c.posted_at,
        posted_at_basis: c.posted_at_basis,
        licence_raw: c.licence_raw,
        credit_line: c.decision!.credit_line ?? "",
        reason: c.decision!.reason,
        rule: c.decision!.rule,
        script_line_id: c.script_line_id,
        rank: 0,
        scores: c.scores!,
        planted: !!c.planted,
        approved_by: null,
        approved_at: null,
        trace: c.trace,
      })).map((v, i) => ({ ...v, rank: i + 1 })),
      rejected: rejectedOut,
      evidence: evidence.slice(0, 12),
      permission_requests: incidentReady ? [] : draftPermissionRequests(story.summary_en, picked.map((c) => ({ title: c.title, owner: c.owner, platform: c.platform, source_url: c.source_url, posted_at: c.posted_at, use_mode: c.decision!.use_mode ?? "link_only", track: c.track, label: c.decision!.label! })), evidence),
      sources: run.sources,
      stats,
      notes,
      disclaimer: DISCLAIMER,
      run: { total_ms: null, llm: run.llm, steps: run.steps },
    };
  });
  result.run.total_ms = now(run);
  run.event("final", `${result.stats.ready} ready · ${result.stats.needs_review} need review · ${result.stats.rejected} rejected in ${(result.run.total_ms / 1000).toFixed(1)} s`);
  return result;
}
