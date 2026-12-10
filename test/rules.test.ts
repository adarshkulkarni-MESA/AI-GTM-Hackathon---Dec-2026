import assert from "node:assert/strict";
import { test } from "node:test";
import { applyVision, classifyLicence, decide } from "../src/rules.js";
import type { Candidate, Vision } from "../src/types.js";

const ctx = { incidentDate: "2026-12-10", incidentDateAssumed: false };
const base = (o: Partial<Candidate>): Candidate => ({
  id: "t", kind: "image", track: "context", preview_url: null, media_url: "https://x/y.jpg", source_url: "https://commons.wikimedia.org/wiki/File:x.jpg",
  platform: "Wikimedia Commons", owner: "Jane Doe", posted_at: null, posted_at_basis: null, licence_raw: "CC BY-SA 4.0", licence_url: null,
  title: "T", description: null, width: null, height: null, found_via: { source: "t", query: "q", line_id: 1 }, script_line_id: 1, trace: [], ...o,
});
const vis = (o: Partial<Vision>): Vision => ({ relevant: true, relevance: 0.9, watermark: false, watermark_text: null, likely_ai: false, clarity: 4, description: "d", note: null, ...o });

test("licence classes: NC/ND are never read as plain BY", () => {
  assert.equal(classifyLicence("BY-NC-SA 2.0").cls, "nc_nd");
  assert.equal(classifyLicence("CC BY-ND 4.0").cls, "nc_nd");
  assert.equal(classifyLicence("BY 2.0").cls, "by");
  assert.equal(classifyLicence("CC BY-SA 4.0").cls, "by");
  assert.equal(classifyLicence("CC0 1.0").cls, "pd");
  assert.equal(classifyLicence("Public domain").cls, "pd");
  assert.equal(classifyLicence("PDM 1.0").cls, "pd");
  assert.equal(classifyLicence("All rights reserved").cls, "arr");
  assert.equal(classifyLicence("GFDL").cls, "unknown");
  assert.equal(classifyLicence(null).cls, "unknown");
});
test("labels: CC0 green, CC BY blue, NC yellow", () => {
  assert.equal(decide(base({ licence_raw: "CC0" }), ctx).label, "green");
  assert.equal(decide(base({}), ctx).label, "blue");
  const nc = decide(base({ licence_raw: "BY-NC 2.0" }), ctx);
  assert.equal(nc.label, "yellow");
  assert.equal(nc.use_mode, "link_only");
});
test("rejects: unknown licence, all rights reserved, no owner", () => {
  assert.equal(decide(base({ licence_raw: "GFDL" }), ctx).reject, "UNKNOWN_LICENCE");
  assert.equal(decide(base({ licence_raw: null }), ctx).reject, "UNKNOWN_LICENCE");
  assert.equal(decide(base({ licence_raw: "All rights reserved" }), ctx).reject, "ALL_RIGHTS_RESERVED");
  assert.equal(decide(base({ owner: null }), ctx).reject, "NO_CLEAR_OWNER");
  assert.equal(decide(base({ owner: "Unknown" }), ctx).reject, "NO_CLEAR_OWNER");
});
test("rejects: wire/stock agencies and other channels, brands", () => {
  assert.equal(decide(base({ owner: "ANI" }), ctx).reject, "AGENCY_OR_STOCK");
  assert.equal(decide(base({ owner: "PTI Photo" }), ctx).reject, "AGENCY_OR_STOCK");
  assert.equal(decide(base({ owner: "Reuters" }), ctx).reject, "AGENCY_OR_STOCK");
  assert.equal(decide(base({ source_url: "https://www.gettyimages.in/detail/1" }), ctx).reject, "AGENCY_OR_STOCK");
  assert.equal(decide(base({ owner: "NDTV" }), ctx).reject, "OTHER_CHANNEL");
  assert.equal(decide(base({ kind: "social_link", platform: "X", source_url: "https://x.com/aajtak/status/1", owner: "@aajtak" }), ctx).reject, "OTHER_CHANNEL");
  assert.equal(decide(base({ owner: "Acme Foods Pvt Ltd" }), ctx).reject, "BRAND_OWNED");
  // a person called Ani is NOT the agency ANI
  assert.equal(decide(base({ owner: "Ani Sharma" }), ctx).reject, null);
});
test("social posts are link-only yellow, never download", () => {
  const d = decide(base({ kind: "social_link", platform: "X", source_url: "https://x.com/eyewitness_blr/status/9", owner: "@eyewitness_blr", licence_raw: null, track: "incident", posted_at: "2026-12-10T04:00:00Z" }), ctx);
  assert.equal(d.label, "yellow");
  assert.equal(d.use_mode, "link_only");
});
test("official gov release on *.gov.in is green link-only", () => {
  const d = decide(base({ kind: "social_link", platform: "Official release", source_url: "https://pib.gov.in/PressReleasePage.aspx?PRID=1", owner: "Press Information Bureau", licence_raw: "Official", track: "incident", posted_at: "2026-12-10T05:00:00Z" }), ctx);
  assert.equal(d.label, "green");
  assert.equal(d.rule, "R5");
  // a look-alike domain is not government
  const fake = decide(base({ kind: "social_link", platform: "Official release", source_url: "https://pib-gov-in.example.com/x", owner: "Press Information Bureau", licence_raw: "Official", track: "incident" }), ctx);
  assert.notEqual(fake.label, "green");
});
test("OLD_EVENT: incident visual posted before the incident date is rejected; same-day passes; compared in IST", () => {
  assert.equal(decide(base({ track: "incident", posted_at: "2026-12-09T10:00:00Z" }), ctx).reject, "OLD_EVENT");
  assert.equal(decide(base({ track: "incident", posted_at: "2026-12-09T20:00:00Z" }), ctx).reject, null); // 01:30 IST on the 10th
  assert.equal(decide(base({ track: "incident", posted_at: "2026-12-10T03:00:00Z" }), ctx).reject, null);
  // context visuals are not time-sensitive
  assert.equal(decide(base({ track: "context", posted_at: "2016-01-01T00:00:00Z" }), ctx).reject, null);
});
test("incident visual with no date can never be better than needs-review", () => {
  assert.equal(decide(base({ track: "incident", posted_at: null }), ctx).label, "yellow");
});
test("vision can only downgrade or reject, never upgrade", () => {
  const c = base({ licence_raw: "BY-NC 2.0" });
  const d = decide(c, ctx);
  assert.equal(applyVision(c, d, vis({})).label, "yellow"); // a perfect image does not lift NC to green
  assert.equal(applyVision(c, d, vis({ watermark: true })).reject, "WATERMARK");
  assert.equal(applyVision(c, d, vis({ likely_ai: true })).reject, "LIKELY_AI");
  assert.equal(applyVision(c, d, vis({ relevant: false, relevance: 0.1 })).reject, "UNRELATED");
  const g = base({ licence_raw: "CC0" });
  assert.equal(applyVision(g, decide(g, ctx), vis({ clarity: 1 })).label, "yellow");
  const rej = decide(base({ owner: null }), ctx);
  assert.equal(applyVision(c, rej, vis({})).reject, "NO_CLEAR_OWNER"); // a rejection stays rejected
});
