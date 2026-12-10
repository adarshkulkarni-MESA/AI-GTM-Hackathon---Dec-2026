# demo_script.md: 2 minutes (use a fresh story from today)

**Before you go on:** run `node scripts/prewarm.mjs https://magicroll-internet-assets.vercel.app <folder-of-script-json>` (wakes the function + Neon, shows source health, caches your demo scripts for 60 min). Then open `/api/health` (all green?). Keep the "Delhi bakery fire (EN)" chip as backup. Gemini can throttle if you run several times in a minute; identical scripts are served from cache, so rehearse with *Plant old image* toggled differently, or tick "refresh" only when you need a live run.

**Story choice for the video (do this in order):**
1. Open with a story that has an official release (a 🟢 `pib.gov.in` / `*.gov.in` source): show the 🟢 with its credit line.
2. Then show a **rejection** with Why? (e.g. a news-channel video → `OTHER_CHANNEL`, or a company-owned image → `BRAND_OWNED`).
3. Then the **planted old image** → `OLD_EVENT`, caught every time (see `gtm/eval_results.md`).

## 0:00–0:15 · Problem (say it, don't show it)
"It's 9 a.m. A fire breaks out in south Delhi. Your desk has the script in ten minutes, and nothing in the library. The fast option is to screenshot a clip from X or another channel. That's how you get a strike. So what do you show?"

## 0:15–1:15 · Live run (60 s)
1. Click **Delhi bakery fire (EN)**. Tick **Plant old test image**. Press **Ctrl/Cmd + Enter**.
2. **While it runs:** point at the **stepper** (Understand → Search → Rights → Verify → Final, with milliseconds) and the **source-health strip** ("Exa, Openverse, Wikimedia are live; YouTube CC returned 0 same-day Creative Commons videos for this incident and says so; nothing is mocked").
3. **When it lands (about 8 s):** read the summary card (what / where / when, language). Point at the **run dashboard**: "67 found, 63 unique, 16 kept, 37 rejected; 88% of what we kept is safe without review."
4. **Honest empty state:** "No openly licensed incident visuals exist for a same-day fire. That is the truth, and the tool says so. What we have is **context** you can use now: the place, fire engines, police."
5. **Needs review (🟡):** open the tab. A 🟡 appears when a source returns an NC/ND-licensed image or a link-only social post, and **that depends on the story**: some runs have none (the Delhi run on 10 Dec had 0–2). If there is one, show its reason, tick it, type your name, **Approve** ("name and time are recorded"). If there is none, say so, and re-run once with the Kannada chip or open an earlier run from **Run history** that has one. Do not pretend.
6. **Rejected tab, Why?:** open the planted item: "An old fire photo reposted as new: `OLD_EVENT`, posted three years before the incident date." Then the real ones: "Five news-channel videos rejected: other channels' footage is theirs." Click **Why?** to show the trace: `source → licence → rule → label → vision → kept/rejected`.

## 1:15–1:40 · Trust (25 s)
"Labels come from a **rule engine in plain code**, not from the AI. The AI can only **downgrade or reject**; it can never upgrade a label. Every decision has a Why. Click **Audit report**: what was used, what was rejected and why, who approved each 🟡 and when. Rights labels are indicative, not legal advice, and a human reviews every visual."

## 1:40–2:00 · Business (20 s)
"For Magicroll, it is an add-on in the editor. Priced per run in credits, included quota on Enterprise. It plugs in through an API and an embed panel (`magicroll_assets.json`). The north star is the share of Magicroll news videos published with at least one Internet Asset. First step: a beta with five news desks that already use Magicroll."

## If something goes wrong
| Symptom | Say / do |
|---|---|
| A source chip shows ⚠ | "That's the health strip doing its job. We show failures; we do not fake data." Continue. |
| Run is slow (30 s+) | "The AI provider is throttling; the app retries and falls back to another model." Fill with the dashboard narration. |
| No incident visuals | Expected: "That's the design truth." |
| Run fails outright | Open **Run history** and reopen the last good run. |


## Level-ladder checklist (show this on screen at ~1:40, or paste in the submission)
| Level | What the judge can verify | Where in the app |
|---|---|---|
| **1 · Fetch** | Real visuals found live from several sources; failed sources shown as skipped, never mocked | Source-health strip; `/api/health`; "found / unique" in the dashboard |
| **2 · Filter** | Deterministic rights labels 🟢🔵🟡; reject codes with reasons; social = link-only; credit line on every 🔵 | Result cards; **Rejected** tab; `src/rules.ts`; `npm test` |
| **3 · Verify + ops** | Date check, vision check on shortlisted items, planted old image caught; stepper, Why? trace, run history, audit report, API + embed + Slack + CSV | Stepper; **Why?**; **Plant old test image**; **Audit report**; `POST /api/v1/assets`; `/?embed=1` |

## 2-minute video shot list (record this yourself; it cannot be recorded for you)
| Time | On screen | Voice-over (one line) |
|---|---|---|
| 0:00 | Slow zoom on a news script; clock at 9 a.m. | "Ten minutes to publish, nothing in the library. Screenshotting another channel gets you a strike." |
| 0:12 | Paste today's story (one with an official release), tick *Plant old image*, Run | "Paste the script, in any Indian language." |
| 0:20 | Stepper + source-health strip | "Live search across five sources. A source that fails is shown as skipped. Nothing is mocked." |
| 0:35 | 🟢 official release card with credit line | "A free-to-use official release, with the credit line ready." |
| 0:50 | **Rejected** tab → open Why? on one real item | "Everything unsafe is rejected with a reason you can read." |
| 1:05 | The planted item: `OLD_EVENT` | "An old photo reposted as new: caught." |
| 1:15 | 🟡 item → Approve with name | "Anything uncertain goes to a human, and the approval is recorded." |
| 1:30 | Audit report + level checklist | "Labels come from code, not the AI; the AI can only downgrade." |
| 1:45 | `magicroll_assets.json` / embed panel | "It drops into the Magicroll editor through an API." |
