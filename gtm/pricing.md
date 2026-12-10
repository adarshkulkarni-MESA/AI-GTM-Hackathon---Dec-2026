# pricing.md: packaging and pricing hypothesis (VALIDATE with founders)

## Facts used
- magicroll.ai (10 Dec 2026): Spark **$23**/mo = 200 credits; Flow **$39**/mo = 350 credits; Enterprise custom; **24 credits = 1 minute of finished video**; Free: 50 credits. (The brief quotes $29/$49 and "coins": confirm which is current.)
- Our measured cost per run: LLM ≈ **₹0.3–0.6** (3 calls, Gemini Flash-Lite).
- **Assumptions (not verified):** Exa ≈ $0.005–0.01 per search × 4 searches/run; YouTube Data API search is free within quota (100 units per search; default quota 10,000 units/day ≈ 100 searches/day, so a quota increase is needed at scale); FX ₹85/US$.

## Unit economics (hypothesis)
| Item | Estimate |
|---|---|
| LLM | ₹0.3–0.6 |
| Exa (4 searches) | ≈ ₹2–3.5 |
| YouTube / free sources | ≈ ₹0 within quota |
| **COGS per run** | **≈ ₹3–5** |

Credit value on Spark ≈ $23 / 200 = **$0.115 ≈ ₹9.8 per credit**.

## Proposal
| Plan | Internet Assets | Logic |
|---|---|---|
| Free | 1 trial run | Let a producer feel it on a real story |
| Spark | **Pay per run: 2 credits** (≈ ₹20; ~80% gross margin) | A 1-min video is 24 credits, so visuals add ≈ 8% to the cost of a news video |
| Flow | **Add-on: 2 credits/run, or 30 runs/month bundled for +$X** (X to be set from willingness-to-pay) | Daily news creators run 1–3 stories a day |
| Enterprise | **Included quota (e.g. 500 runs/month)** + audit report export + approvals log + API/embed | Sold on P3's value: liability and audit trail, not credits |

## How to validate (this week)
1. Ask 5 news desks: "How many stories a day need outside visuals? What do you pay for agency/stock today?"
2. Ask Magicroll founders: current prices; credit economics; whether add-ons can be priced per action.
3. Test 2 credits vs 3 credits per run with beta desks; watch run volume, not just revenue.
4. Replace the Exa estimate with a real invoice figure after the first 100 runs.

**This is a hypothesis, not a price list.** Numbers above are for discussion.
