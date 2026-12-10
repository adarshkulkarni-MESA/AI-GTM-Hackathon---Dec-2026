# Demo walkthrough: how to present the app (about 6 minutes, with a 2-minute cut)

Live app: https://magicroll-internet-assets.vercel.app

## 0. Before you go on (do this 30–60 minutes earlier)
1. Open `/api/health`. Every source should say ok. If the LLM line shows a quota problem, fix the key first (see DEPLOY.md).
2. **Pick today's story.** Copy 3–5 sentences from a same-day news report, facts only. The app only accepts incident dates from the last 2 days, so a story from last week will confuse the demo. Backups: the three sample chips, and `eval/scripts/*.json` (real 10 Dec 2026 stories in English, Hindi, Kannada).
3. **Rehearse it once with "Plant old test image" ticked.** Look at the result. Keep a story that shows: at least one link-only incident video or a good context visual, and a few rejections.
4. **Caching:** the same script + options within 60 minutes returns instantly from the cache (no live stepper). For the live stepper, demo a *different* story, or one you last ran more than 60 minutes ago. Keep the rehearsed run in **Run history** as your safe backup.
5. Do not run more than about 10 stories in total today: YouTube and Gemini have daily limits.

## 1. The flow (what to click, what to say)

**0:00 · Hook (no screen, 20 s)**
"A story breaks at 9 a.m. Your library has nothing from today. The fast option is a screenshot from X, WhatsApp or another channel, and that is how a desk gets a copyright strike. This tool answers one question: what can I put on screen right now, and can I defend it?"

**0:20 · The one rule (15 s)**
"Rights labels come from plain code, not from the AI. The AI can only make a label stricter. It can never make one more generous."

**0:35 · Live run (60 s)**
Paste the story. Tick **Plant old test image**. Press Ctrl/Cmd + Enter.
While it runs, point at the **stepper**: "Understand, Search, Rights, Verify, Final." Then the **source-health strip**: "Five live sources. If one fails or is rate-limited it shows as skipped. Nothing is mocked."
Say: "The AI reads the script and writes the searches. The rights step is code. Then the AI looks at each shortlisted image."

**1:35 · The result (75 s)**
- Read the **summary card** (what, where, when, language).
- **Dashboard:** "Found, unique, kept, rejected, and how much is safe without review."
- **Context visuals** with a 🟢 or 🔵: open one, show the **credit line**: "Ready to paste into the video."
- **Honest empty state:** "For a same-day incident there are almost never openly licensed photos. That is the truth, and the tool says so instead of faking it."
- **Needs review (🟡):** open one. "Link-only: social posts and some licences. A human approves." Tick it, type your name, **Approve**: "Name and time are recorded."

**2:50 · Rejected and the planted image (60 s)**
Open the **Rejected** tab.
- Click **Why?** on another channel's video: "Source, licence, rule, label, vision, rejected. Other channels' footage is theirs to license."
- Open the planted item: "An old photo reposted as new. Rejected `OLD_EVENT`, posted before the incident date. We planted it, and it was caught in all 13 of our test runs."

**3:50 · Trust and fit (30 s)**
Click **Audit report**: "What was used, what was rejected and why, who approved each risky item." Mention `POST /api/v1/assets`, `magicroll_assets.json` and the embed panel: "This drops into the Magicroll editor."

**4:20 · Go-to-market (45 s)**
"First users: regional digital news desks already on Magicroll. Editors and standards heads approve because of the audit trail. Why now: YouTube is the main news video platform in India (58% of respondents in the 2026 Reuters Institute survey), and the 2025 ANI strike dispute showed how costly a strike can be." Click the header's **ROI calculator**: "With our assumptions, 8 stories a day saves about 52 producer hours a month for about ₹4,100 of credits. Those inputs are assumptions we have not measured; the calculator lets any desk use its own numbers." Then **Rights checker**: "A free one-item checker for creators. It is our lead magnet."

**5:05 · Honest limits and next (45 s)**
"This is an MVP. Same-day incident visuals are rarely free, so most results are context. We tested on 13 real stories: the planted image was caught every time, 39 of 40 sampled rejections were correct, and about 7 in 10 kept items were useful after fixes. That is judged by us, not by editors, so an editor still reviews every visual. Next: a beta with five Magicroll news desks, reverse-image search, and paid quotas. We need introductions to those desks."

## 2. The 2-minute cut
Hook, live run, one 🔵 credit line, Rejected + planted image, audit report, one sentence of limits.

## 3. If something goes wrong
| Symptom | What to do and say |
|---|---|
| A source shows ⚠ or skipped | "That is the health strip doing its job. We show failures, we do not fake data." Keep going. |
| Run takes over 30 s | "The AI provider is throttling; the app retries." Talk through the stepper. Runs are 12–60 s. |
| "Run failed" | Open **Run history** and show the rehearsed run. Say it is the same pipeline. |
| No incident visuals | "Expected. Same-day incident photos are rarely free; here is what we do instead." |
| A weak context image appears | "This is why a human reviews every item. The label says it is allowed, not that it fits." |

## 4. Likely questions
- **Is it legal advice?** No. Labels are indicative; an editor reviews every visual.
- **Why not let the AI decide?** It can be talked into things. Code gives the same answer every time and can be audited.
- **How accurate is it?** About 71% of kept items useful on six re-tested stories (43% before our fixes), 13/13 old-image catches, 39/40 sampled rejections right. Small sample, judged by us.
- **Does Magicroll use it today?** No. It is a prototype with an API and embed ready; we have not talked to Magicroll yet.
- **What does it cost to run?** A few rupees per run (an estimate, not yet invoiced); the free tiers cap how many runs a day.

## 5. Do not say
- Any customer, editor quote or "minutes saved" figure (none exists yet).
- That it "guarantees" legal safety.
- Magicroll customer counts, funding or pricing as fact (unconfirmed).
