import assert from "node:assert/strict";
import { test } from "node:test";
import { incidentWindowStartIso, todayIST } from "../src/config.js";

const now = new Date("2026-12-10T10:00:00Z"); // 15:30 IST, Thursday 10 Dec 2026
test("search window starts at 00:00 IST on the incident date, never older than 3 days", () => {
  assert.equal(todayIST(now), "2026-12-10");
  assert.equal(incidentWindowStartIso(null, now), "2026-12-09T18:30:00.000Z"); // today 00:00 IST
  assert.equal(incidentWindowStartIso("2026-12-10", now), "2026-12-09T18:30:00.000Z");
  assert.equal(incidentWindowStartIso("2026-12-09", now), "2026-12-08T18:30:00.000Z"); // "Wednesday night"
  assert.equal(incidentWindowStartIso("2026-12-03", now), "2026-12-09T18:30:00.000Z"); // mis-read last week → today
  assert.equal(incidentWindowStartIso("2026-12-20", now), "2026-12-09T18:30:00.000Z"); // future → today
});
