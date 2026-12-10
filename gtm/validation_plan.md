# validation_plan.md: replacing guesses with confirmed facts

**Status:** nothing here has been done yet. Claude cannot talk to people; the team has to. Every number in `pricing.md` and every Magicroll fact marked "not verifiable" in `README.md` stays an **assumption** until this is filled in. Do not present assumptions as findings.

## Who to talk to (aim for 3 conversations, 20 minutes each)
1. **A Magicroll person** (product or customer success): confirms product facts and pricing structure.
2. **A newsroom video producer or editor** who cuts same-day stories: confirms the pain and the time saved.
3. **A newsroom legal / standards editor** (optional, high value): confirms what "safe to use" means to them.

## Interview script (ask, don't pitch; write answers verbatim)
**Newsroom editor / producer**
1. Walk me through the last same-day story you cut. Where did the visuals come from? How long did that take, in minutes?
2. What did you do when you had nothing from your own camera team?
3. Has a desk ever received a copyright complaint or takedown? What happened?
4. Which source would you never use, and which would you use with a credit?
5. Here is a 60-second run (show the live app). What would you trust? What would you re-check anyway? What is missing?
6. If this saved you time, what would it be worth per month, per seat or per story? (Let them name a number first.)

**Magicroll**
1. Which plans exist today and what do they cost? (Confirms or replaces the hypotheses in `pricing.md`.)
2. How do users add media in the editor today? Is there an integration point (API, plugin, panel)?
3. What do news customers ask for most often?
4. Is there a credits model? What is a credit worth?

## What to record
| Field | Value |
|---|---|
| Name, role, outlet (only if they agree to be named) | |
| Minutes spent finding visuals on the last story (their number) | |
| Their quote, verbatim, with permission to cite | |
| Which hypothesis it confirms or kills (see table below) | |

## Hypotheses to confirm or kill
| # | Hypothesis in our docs | Source of truth |
|---|---|---|
| H1 | Finding same-day visuals takes a producer 20+ minutes | Interviews (record actual minutes) |
| H2 | Editors want labels + a human approval step, not auto-use | Interview Q5 |
| H3 | ~2 credits ≈ ₹20 per run is acceptable | Interview Q6 + Magicroll Q1/Q4 |
| H4 | Enterprise buyer is the editor / legal head | Interview 3 |
| H5 | Magicroll has an editor surface we can embed into | Magicroll Q2 |

## Outreach draft (for the team to send themselves; not sent)
> Hi [name], I'm a student at Mesa School of Business building an "Internet Assets" tool for Magicroll AI as part of a hackathon. It finds same-day visuals for a news script and labels which are safe to use. Could I have 20 minutes to watch you cut a story, or to show you a 60-second demo and hear what's wrong with it? I'm not selling anything. Live demo: https://magicroll-internet-assets.vercel.app

## After the calls
Update `pricing.md`, `company.md` and `judge_qa.md` with confirmed numbers, and quote the editor in `submission_note.md` ("saved X minutes", their words, with permission). If nothing is confirmed by submission, say so plainly in the note.
