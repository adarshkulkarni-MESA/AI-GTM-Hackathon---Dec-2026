# submission_note.md

**Project:** Internet Assets for Magicroll AI · **Quest 01** · **Level reached: 3** (Fetch → Filter → Verify + ops), with the Exa and YouTube connectors both verified live.

## What it does
Paste a same-day news script (any Indian language) → finds real visuals live → rule engine labels rights (🟢 free · 🔵 free with credit · 🟡 needs review) → rejects unsafe items with a reason → returns the list with credit lines, a Why? trace, an audit report and an export for Magicroll.

## Sources used
| Source | Track | Status on 10 Dec 2026 |
|---|---|---|
| Openverse API | Context | Live, no key |
| Wikimedia Commons API | Context | Live, no key (rate-limits some shared IPs) |
| Exa `/search` (from 00:00 IST on the incident date) | Incident: official releases, social/Telegram/YouTube links, and same-day articles as **evidence only** | Live (key supplied) |
| YouTube Data API v3 (`videoLicense=creativeCommon`, confirmed with `videos.list`) | Incident + context video | Live (key supplied). Returns CC-confirmed videos for context queries; 0 for same-day incidents so far |
| Flickr | Optional | Not built |

## Tools
TypeScript + Node 22 + Express (no build step; `tsx`); vanilla-JS UI; **Gemini** (`gemini-flash-lite-latest`, with fallback across models) for understanding, a batched vision check on the top 5 images, and a reject-only relevance screen; **Neon Postgres** for run history (local JSON also written); Playwright for UI testing. 13 automated tests (`npm test`).

## What is enforced in code
Labels come only from the deterministic rule engine (`src/rules.ts`); the LLM can only downgrade or reject. Social posts are link-only (never downloaded or re-hosted). Reject: wire/stock, other channels, brand-owned, no clear owner, unknown licence, all-rights-reserved, old event, watermark, likely AI, unrelated, duplicate. Never invent owner, date, licence or URL. Footer on every screen: *"Rights labels are indicative, not legal advice. A human editor reviews every visual before publishing."*

## Evidence it works (live, 10 Dec 2026)
Three real incidents (EN Delhi fire, HI Lucknow fire, KN Devanahalli bus accident). Runs complete in 7–40 s (7 s typical; slower when the LLM provider throttles). Delhi run: 67 found → 63 unique → 16 kept (14 ready, 2 review) → 37 rejected; 0 openly licensed incident visuals (expected). 3 LLM calls, ≈ ₹0.3–0.6 per run.

## Known limits (honest)
1. **No openly licensed incident visuals** appear for same-day stories. That is the design truth, not a bug.
2. **YouTube CC rarely has same-day incident footage.** Live runs on 3 real incidents returned 0 CC videos in the incident window; context CC videos come back but are mostly unrelated and are rejected as UNRELATED. Treat YouTube as a long-tail source, not a main one.
3. **Exa returned no X/Instagram/Facebook posts** for today's incidents (YouTube and Telegram only), so eyewitness 🟡 links are sparse. Rejections of news-channel videos are real and visible.
4. **Vision runs on the top 5 images only;** others rely on a text-match floor. A re-uploaded old image with a fresh date would pass the date check (reverse-image search is future work).
5. **Gemini rate limits:** bursts of runs can be throttled (we back off and fall back across models); space demo runs ~30 s apart.
6. **Wikimedia may rate-limit** some shared IPs.
7. Openverse gives no capture date, so context visuals show "date unknown" (not time-sensitive).
8. Run history in Neon; no authentication yet (prototype). Not deployed.
9. Webhook (Slack) implemented but not tested live (no webhook URL).
10. Magicroll facts in the GTM pack were partly **not verifiable on magicroll.ai** (see `README.md` table); pricing numbers are hypotheses.
