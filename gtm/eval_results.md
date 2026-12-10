# eval_results.md: hand-judged proof on 13 real same-day stories (10 Dec 2026)

**Read this first (honest caveats).**
- The judge is **Claude reading each kept item's title, owner, source and the vision model's description**, not an editor, and not every image was opened. It is a hand-judging pass by the builder's assistant, not a newsroom study. **No editor has judged these results, and no "minutes saved" figure exists yet** (see `validation_plan.md`).
- 13 scripts: 5 English, 4 Hindi, 4 Kannada. Each is a short script written **only from facts in a same-day report** (see `eval/scripts/`). N is small; treat the percentages as indicative.
- Two passes. **Pass 1** (13 runs) used the code as first deployed. After reading pass 1 I fixed what I saw (below). **Pass 2** reran the same scripts but **only 6 of 13 finished**: the **Gemini free-tier daily quota ran out** (limit 500 requests/day per model; resets in about 20 h). The other 7 are not re-measured. Raw outputs: `eval/results_first_run/` and `eval/results_after_fixes/`.

## Judging rule
A kept item counts as **useful** if an editor could plausibly drop it into that story's video: it shows the incident, or the same kind of scene or object (a fire engine, a rice mill, a Haryana Roadways bus, the named place). It counts as a **miss** if the subject is wrong, antique or foreign (an old steam fire engine, a US warehouse fire for a Gwalior fire), an organisation's building that merely responded (police HQ), or an unrelated official bulletin. Recall (what we failed to find) is **not** measured.

## Results
| Measure | Pass 1 (13 runs) | Pass 2 after fixes (6 runs) | Pass 1 on the same 6 scripts |
|---|---|---|---|
| Items kept | 97 | 24 | 55 |
| Useful (hand-judged) | 42 | 17 | 20 |
| **Precision of the kept list** | **43 %** | **71 %** | **36 %** |
| Planted old image rejected `OLD_EVENT` | **13 / 13** | **6 / 6** | |
| Runs that found an actual same-day, on-topic incident video (link-only 🟡) | 3 / 13 (Amritsar, Sangrur, Pithoragarh) | 2 / 6 (Amritsar, Sangrur) | |

**Rejections.** I sampled 40 rejected items at random from pass 2 (338 non-duplicate rejections in 6 runs). **39 / 40 were correct** (wrong country or topic, other news channels, wire agencies, company-owned, unclear licence, unrelated Telegram posts). **1 was wrong:** the one video of the real Amritsar hospital fire was rejected as `WATERMARK` because the vision model read the hospital's own signboard ("Bajwa hospital") as a watermark. Not fixed yet; there was no quota left to verify a fix.

## Per-script (pass 1 → pass 2), useful / kept
| Script | Pass 1 | Pass 2 |
|---|---|---|
| en1 Amritsar hospital fire | 2 / 10 | 1 / 1 |
| en2 Thane meter-room fire | 6 / 9 | 3 / 3 |
| en3 Dhule bus accident | 1 / 11 | 1 / 2 |
| en4 Delhi Bhajanpura collapse | 2 / 12 | 1 / 3 |
| en5 Sangrur teachers detained | 4 / 5 | 3 / 3 |
| hi1 Karnal rice-mill fire | 5 / 8 | 8 / 12 |
| hi2 Pithoragarh cylinder blast | 2 / 4 | not re-run |
| hi3 Hansi bus–tractor | 8 / 10 | not re-run |
| hi4 Dabra scrap-godown fire | 5 / 12 | not re-run |
| kn1 Nelamangala hit-and-run | 2 / 2 | not re-run |
| kn2 Basapura tiger | 4 / 7 | not re-run |
| kn3 Mangaluru Falnir clash | 1 / 4 | not re-run |
| kn4 Devanahalli bus | 0 / 3 | not re-run |

## What pass 1 showed, and what I changed
1. **Unrelated official bulletins kept.** Dhule kept six All India Radio news items as 🟡 because the relevance screen was unavailable (Gemini throttled) and the code kept them. **Fix:** web items with a text match below 0.4 are now rejected when the screen cannot run. Dhule's kept list went from 11 to 2.
2. **Antique, foreign and "responding organisation" images** (steam fire engine, Texas warehouse fire, Delhi Police HQ for a house collapse). **Fix:** vision rubric now scores these at most 0.3.
3. **30 Openverse thumbnails returned HTTP 424**, so they were never vision-checked and stayed in the list as 🟡 (Golden Temple under a hospital-fire story). **Fix:** retry with the direct image URL; context items that still cannot be checked need a strong text match or are dropped.
4. Still open: in pass 2 some Wikimedia items still showed no vision description (cause not yet found), and one antique "Old model fire engine" survived that way.

## What this does and does not show
- **Shows:** the safety side works on this sample: the planted old image was caught every time, and 39 of 40 sampled rejections were right. Same-day incident visuals are rarely free to use, so most kept items are 🔵/🟡 **context**, and only 🟡 link-only incident videos are real eyewitness material.
- **Does not show:** that editors prefer it, that it saves time, or recall. With a 71 % hit rate on six runs, an editor still has to review every item (as the footer says).
- **Reliability risk found:** a free Gemini key allows roughly 60–80 runs a day. See `DEPLOY.md` for the fix (billing on the Gemini project, or `ANTHROPIC_API_KEY` as failover, plus `scripts/prewarm.mjs`).

## Reproduce
`BASE=https://magicroll-internet-assets.vercel.app ./eval/run_all.sh` writes new results to `eval/results_new/`.
