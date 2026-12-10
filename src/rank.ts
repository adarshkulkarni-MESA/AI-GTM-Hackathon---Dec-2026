import type { Candidate, Label, Scores, Understanding } from "./types.js";

const STOP = new Set(["the", "and", "for", "with", "from", "india", "area", "near", "this", "that", "photo", "image", "stock"]);
const tokens = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 3 && !STOP.has(t));

/** Cheap deterministic relevance before any vision call: how many query/place words the item's own text contains. */
export function textRelevance(c: Candidate, story: Understanding): number {
    const hayText = `${c.title} ${(c.description ?? "").replace(/^Tags:/, "")}`.toLowerCase();
  const q = [...new Set(tokens(c.found_via.query))];
  const qHit = q.length ? q.filter((t) => hayText.includes(t)).length / q.length : 0;
  const place = [...new Set(tokens(story.where ?? ""))];
  const pHit = place.length ? place.filter((t) => hayText.includes(t)).length / place.length : 0;
  return Math.min(1, 0.65 * qHit + 0.35 * pHit);
}

const RIGHTS: Record<Label, number> = { green: 1, blue: 0.85, yellow: 0.4 };

/** rank = relevance 50% + rights safety 30% + recency 10% + clarity 10% */
export function score(c: Candidate, story: Understanding, now = Date.now()): Scores {
  const relevance = c.vision ? Math.min(1, 0.4 * (c.scores?.relevance ?? 0) + 0.6 * c.vision.relevance) : textRelevance(c, story);
  const rights = c.decision?.label ? RIGHTS[c.decision.label] : 0;
  let recency = 0.5; // context visuals are not time-sensitive
  if (c.track === "incident") {
    const ageH = c.posted_at ? Math.max(0, (now - new Date(c.posted_at).getTime()) / 3.6e6) : 24;
    recency = Math.max(0, 1 - ageH / 24);
  }
  const clarity = c.vision ? (c.vision.clarity - 1) / 4 : c.width && c.height ? Math.min(1, Math.min(c.width, c.height) / 720) : 0.5;
  const rank = 0.5 * relevance + 0.3 * rights + 0.1 * recency + 0.1 * clarity;
  const r = (x: number) => Math.round(x * 1000) / 1000;
  return { relevance: r(relevance), rights: r(rights), recency: r(recency), clarity: r(clarity), rank: r(rank) };
}
