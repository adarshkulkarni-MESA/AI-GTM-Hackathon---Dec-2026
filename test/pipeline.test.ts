import assert from "node:assert/strict";
import { test } from "node:test";
import { normUrl } from "../src/pipeline.js";

test("dedupe key keeps identity-bearing query strings (Commons curid) but drops tracking params", () => {
  assert.notEqual(normUrl("https://commons.wikimedia.org/w/index.php?curid=1"), normUrl("https://commons.wikimedia.org/w/index.php?curid=2"));
  assert.equal(normUrl("https://www.flickr.com/photos/a/1/?utm_source=x"), normUrl("https://flickr.com/photos/a/1"));
  assert.equal(normUrl("https://x.com/u/status/1?s=20&utm_campaign=z"), normUrl("https://x.com/u/status/1?s=20"));
});
