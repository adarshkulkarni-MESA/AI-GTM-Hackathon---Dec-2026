import assert from "node:assert/strict";
import { test } from "node:test";
import { decide } from "../src/rules.js";
import { classifyExa } from "../src/sources/exa.js";

// Fixture shaped like Exa /search results. This tests classification logic only; the product never mocks data.
const results = [
  { url: "https://x.com/eyewitness_blr/status/111", title: "Fire at KR Market", publishedDate: "2026-12-10T04:10:00.000Z", text: "Flames visible from the flyover" },
  { url: "https://x.com/aajtak/status/222", title: "Aaj Tak on the fire", publishedDate: "2026-12-10T04:30:00.000Z" },
  { url: "https://x.com/olduser/status/333", title: "Old fire", publishedDate: "2026-12-08T04:30:00.000Z" },
  { url: "https://pib.gov.in/PressReleasePage.aspx?PRID=999", title: "Statement", publishedDate: "2026-12-10T06:00:00.000Z" },
  { url: "https://www.ndtv.com/bengaluru-news/fire-1", title: "Fire at KR Market", publishedDate: "2026-12-10T05:00:00.000Z" },
];
const ctx = { incidentDate: "2026-12-10", incidentDateAssumed: false };

test("Exa results: social/gov become candidates, articles become evidence only", () => {
  const { cands, evidence } = classifyExa(results, "KR Market fire", 1);
  assert.equal(cands.length, 4);
  assert.equal(evidence.length, 1);
  assert.equal(evidence[0]!.domain, "ndtv.com");
  assert.equal(evidence[0]!.wire_or_channel, true);
  assert.ok(cands.every((c) => c.kind === "social_link" && c.media_url === null), "articles/social are never media");
});
test("incident rules over Exa candidates", () => {
  const { cands } = classifyExa(results, "KR Market fire", 1);
  const by = (u: string) => decide(cands.find((c) => c.source_url.includes(u))!, ctx);
  assert.equal(by("eyewitness_blr").label, "yellow");
  assert.equal(by("eyewitness_blr").use_mode, "link_only");
  assert.equal(by("aajtak").reject, "OTHER_CHANNEL");
  assert.equal(by("olduser").reject, "OLD_EVENT");
  const gov = by("pib.gov.in");
  assert.equal(gov.label, "green");
  assert.equal(gov.use_mode, "link_only");
});
