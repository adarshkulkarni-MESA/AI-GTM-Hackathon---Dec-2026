import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRights } from "../src/checker.js";

const NOW = new Date("2026-12-10T08:00:00Z");
const ok = (r: ReturnType<typeof checkRights>) => { assert.equal(r.ok, true); return r as Extract<typeof r, { ok: true }>; };

test("CC BY photo by a named person is Free with credit and gets a credit line", () => {
  const r = ok(checkRights({ url: "https://commons.wikimedia.org/wiki/File:X.jpg", owner: "Jane Doe", licence: "CC BY 4.0", title: "Fire engine" }, NOW));
  assert.equal(r.label, "blue");
  assert.match(r.credit_line ?? "", /Jane Doe/);
});

test("CC0 is Free to use", () => {
  assert.equal(ok(checkRights({ url: "https://example.org/a.jpg", owner: "Jane Doe", licence: "CC0 1.0" }, NOW)).label, "green");
});

test("NC licence needs review, not a free pass", () => {
  assert.equal(ok(checkRights({ url: "https://example.org/a.jpg", owner: "Jane Doe", licence: "CC BY-NC 4.0" }, NOW)).label, "yellow");
});

test("an X post is link-only review whatever the user says about the licence", () => {
  const r = ok(checkRights({ url: "https://x.com/someone/status/123", owner: "someone", licence: "CC0" }, NOW));
  assert.equal(r.label, "yellow");
  assert.equal(r.use_mode, "link_only");
});

test("an official gov.in page is Free to use; a look-alike is not", () => {
  assert.equal(ok(checkRights({ url: "https://pib.gov.in/PressReleasePage.aspx?PRID=1", licence: "" }, NOW)).label, "green");
  const fake = ok(checkRights({ url: "https://pib.gov.in.evil.com/x", licence: "" }, NOW));
  assert.notEqual(fake.label, "green");
});

test("all rights reserved and missing licence are rejected, never shown as usable", () => {
  assert.equal(ok(checkRights({ url: "https://example.org/a.jpg", owner: "Jane Doe", licence: "All rights reserved" }, NOW)).reject, "ALL_RIGHTS_RESERVED");
  assert.equal(ok(checkRights({ url: "https://example.org/a.jpg", owner: "Jane Doe", licence: "" }, NOW)).reject, "UNKNOWN_LICENCE");
});

test("agency and no-owner items are rejected", () => {
  assert.equal(ok(checkRights({ url: "https://example.org/a.jpg", owner: "Getty Images", licence: "CC BY" }, NOW)).reject, "AGENCY_OR_STOCK");
  assert.equal(ok(checkRights({ url: "https://example.org/a.jpg", owner: "", licence: "CC BY" }, NOW)).reject, "NO_CLEAR_OWNER");
});

test("a visual posted before today cannot illustrate today's story (OLD_EVENT)", () => {
  const r = ok(checkRights({ url: "https://example.org/a.jpg", owner: "Jane Doe", licence: "CC BY", same_day_story: true, posted_at: "2026-12-01" }, NOW));
  assert.equal(r.reject, "OLD_EVENT");
});

test("an invalid link is a 400-style error, and every answer carries the disclaimer", () => {
  assert.equal(checkRights({ url: "not a link" }, NOW).ok, false);
  assert.match(ok(checkRights({ url: "https://example.org/a.jpg", owner: "Jane Doe", licence: "CC BY" }, NOW)).disclaimer, /not legal advice/);
});
