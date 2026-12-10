# company.md

## What we do
An **Internet Assets agent** that sits inside Magicroll's video engine. A producer pastes today's script, in any Indian language. In seconds the agent finds real, current visuals on the open web, checks the rights with a deterministic rule engine, rejects the unsafe ones with a reason, and returns **only what the editor can defend**, each with a ready credit line.

One sentence: **"Today's story on video in minutes, with no copyright strike."**

## The problem (from the brief, plus what we saw today)
- Magicroll's B-roll comes from its own library and user uploads. When news breaks, no matching visuals exist yet.
- The shortcut (grab from Google Images, X, WhatsApp, other channels) risks strikes and legal exposure.
- **Design truth, confirmed live on 10 Dec 2026:** for a same-day Delhi fire (67 candidates found, 63 unique) we found **zero openly licensed incident visuals**. 14 context visuals were safe to use (place, objects), 2 needed review, and 37 candidates were rejected, including 5 news-channel videos (`OTHER_CHANNEL`). Honest answers are the product.

## Proof we can claim (all measured on our own prototype, 10 Dec 2026)
| Claim | Evidence |
|---|---|
| Works on a same-day story in English, Hindi and Kannada | Three real incidents reported that day (Delhi bakery fire, Lucknow shelter-home fire, Devanahalli bus accident). See `sample_script_sources.md`. |
| Fast | Full run 7–40 s on live sources (7 s typical when the LLM is not throttled). Under 60 s target. |
| Cheap to run | 3 LLM calls per run, about ₹0.3–0.6 per run in LLM cost (Gemini Flash-Lite, measured). |
| Every decision is explainable | "Why?" trace on every visual and every rejection; one-click audit report. |
| The AI cannot talk its way past the rules | Labels come only from `rules.ts`; the LLM can only downgrade or reject. 12 automated tests, including "vision can never upgrade a label" and "a look-alike gov domain is not government". |
| Old images are caught | Incident visual dated before the incident date is rejected `OLD_EVENT` (test-planted item in the demo). |
| Integrates | `POST /api/v1/assets` (versioned JSON), `magicroll_assets.json` export, `/?embed=1` iframe mode. |

**Not claimable yet:** any customer outcome, any accuracy percentage, any Magicroll user number. We have not run it with a newsroom.

## Alternatives (what people do today)
| Alternative | Why it fails for same-day news |
|---|---|
| Google Images / X / WhatsApp grabs | Fast, but unlicensed. Strike and liability risk lands on the creator or the desk. |
| Wire/stock subscriptions (Getty, ANI, PTI and similar) | Licensed and good, but cost, per-seat contracts, and breaking-news coverage gaps. They also cannot be redistributed freely. (Pricing not verified; assumption.) |
| Wait for your own crew | Slow. A small digital desk does not have a camera everywhere. |
| Stock libraries | Safe but generic, with no coverage of today's incident. |
| Magicroll's current library + uploads | Great for evergreen B-roll; empty at the moment of breaking news. |

## Voice
Plain, calm, newsroom-direct. Short sentences. Say what we found and what we could not. Never "AI magic". Never promise legal safety ("indicative, not legal advice"). Lead with the editor's deadline, then the risk.
