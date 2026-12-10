import assert from "node:assert/strict";
import { test } from "node:test";
import { draftPermissionRequests } from "../src/permission.js";
import { placeMismatch } from "../src/rank.js";
import { applyVision, decide } from "../src/rules.js";
import { FLICKR_LICENCES, mapFlickr } from "../src/sources/flickr.js";
import type { Candidate, Understanding, Vision } from "../src/types.js";

const ctx = { incidentDate: "2026-12-10", incidentDateAssumed: false };
const base = (o: Partial<Candidate>): Candidate => ({
  id: "t", kind: "video", track: "context", preview_url: null, media_url: null, source_url: "https://www.youtube.com/watch?v=abc",
  platform: "YouTube (Creative Commons)", owner: "Someone", posted_at: null, posted_at_basis: null, licence_raw: "CC BY (YouTube Creative Commons)", licence_url: null,
  title: "T", description: null, width: null, height: null, found_via: { source: "YouTube", query: "q", line_id: 1 }, script_line_id: 1, trace: [], ...o,
});
const story = (where: string): Understanding => ({ language: "English", language_code: "en", summary_en: "s", what: null, where, when: null, incident_date: null, people: [], orgs: [], objects: [], lines: [], incident_queries: [], context_queries: [], official_bodies: [] });
const vis = (o: Partial<Vision>): Vision => ({ relevant: true, relevance: 0.9, watermark: false, watermark_text: null, likely_ai: false, clarity: 4, description: "d", note: null, ...o });

test("brand heuristic: run-together handles and company words are rejected as BRAND_OWNED", () => {
  assert.equal(decide(base({ owner: "firetrixengineering" }), ctx).reject, "BRAND_OWNED"); // the headline false positive
  assert.equal(decide(base({ owner: "Acme Industries" }), ctx).reject, "BRAND_OWNED");
  assert.equal(decide(base({ owner: "Fire Trix Engineering Pvt. Ltd." }), ctx).reject, "BRAND_OWNED");
  assert.equal(decide(base({ owner: "Jane Doe" }), ctx).label, "blue"); // an ordinary person is untouched
});
test("promo heuristic: factory/how-it-is-built videos are BRAND_OWNED", () => {
  assert.equal(decide(base({ title: "How the World Giant 100FT Fire Truck Is Built" }), ctx).reject, "BRAND_OWNED");
  assert.equal(decide(base({ title: "Fire engine factory tour" }), ctx).reject, "BRAND_OWNED");
  assert.equal(decide(base({ title: "Firefighters battle a warehouse blaze" }), ctx).label, "blue");
});
test("government owners are not treated as brands", () => {
  const d = decide(base({ owner: "Karnataka Fire and Emergency Services", kind: "social_link", licence_raw: null, platform: "YouTube", title: "Press briefing" }), ctx);
  assert.equal(d.reject, null);
  assert.equal(d.label, "yellow"); // social post: link-only, never better than needs review
});
test("place preference: an item that names another city is flagged, the story's own city is not", () => {
  assert.equal(placeMismatch(base({ title: "Hyderabad fire engine" }), story("KR Market, Bengaluru")), "hyderabad");
  assert.equal(placeMismatch(base({ title: "Fire Engine Bangalore" }), story("KR Market, Bengaluru")), null); // alias of the same city
  assert.equal(placeMismatch(base({ title: "Old fire engine, India" }), story("KR Market, Bengaluru")), null); // no city named: no penalty
});
test("vision floors: weak context matches are rejected, and vision can never upgrade", () => {
  const c = base({ track: "context" });
  const d = decide(c, ctx);
  assert.equal(applyVision(c, d, vis({ relevance: 0.5 })).reject, "UNRELATED"); // right object, wrong place: below the 0.6 context floor
  assert.equal(applyVision(c, d, vis({ relevance: 0.8 })).label, "blue");
  const y = { ...d, label: "yellow" as const };
  assert.equal(applyVision(c, y, vis({ relevance: 0.95 })).label, "yellow"); // never upgraded
});
test("Flickr: only CC BY / BY-SA / CC0 / PDM rows are mapped; NC/ND/ARR are dropped", () => {
  const rows = [
    { id: "1", owner: "o1", ownername: "Ann", title: "a", license: "4", dateupload: "1796860000", url_l: "https://live.staticflickr.com/a.jpg" },
    { id: "2", owner: "o2", ownername: "Bob", title: "b", license: "2" }, // BY-NC
    { id: "3", owner: "o3", ownername: "Cy", title: "c", license: "0" }, // all rights reserved
    { id: "4", owner: "o4", ownername: "Di", title: "d", license: "9", url_m: "https://live.staticflickr.com/d.jpg" },
  ];
  const out = mapFlickr(rows, { q: "fire", lang: "en", line_id: 1 }, "context");
  assert.deepEqual(out.map((c) => c.licence_raw), [FLICKR_LICENCES["4"], FLICKR_LICENCES["9"]]);
  assert.equal(decide(out[0]!, ctx).label, "blue");
  assert.equal(decide(out[1]!, ctx).label, "green");
});
test("permission drafts use only known fields and never invent contacts", () => {
  const reqs = draftPermissionRequests("A fire at X.", [
    { title: "Fire video", owner: "@blrfire", platform: "X", source_url: "https://x.com/blrfire/status/1", posted_at: "2026-12-10T04:00:00Z", use_mode: "link_only", track: "incident", label: "yellow" },
  ], []);
  assert.equal(reqs.length, 1);
  assert.match(reqs[0]!.body, /@blrfire/);
  assert.match(reqs[0]!.body, /\[your name\]/); // placeholders for the editor, not invented names
  assert.doesNotMatch(reqs[0]!.body, /@[a-z0-9-]+\.(com|in)/); // no invented email addresses
  assert.equal(draftPermissionRequests("s", [], []).length, 0);
});
