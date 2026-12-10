# judge_qa.md: 8 likely founder questions

**1. Why are there no 🟢 incident photos?**
Because they almost never exist on the day. Same-day photos are owned by the photographer, the agency or the channel. We checked live on 10 Dec 2026: for a Delhi fire, 0 of 63 unique candidates were openly licensed incident visuals. So we show **context** visuals (place, objects), which are often 🟢/🔵, and **link-only** sources for the incident (🟡). Showing a "free" incident photo would be a lie. The honesty is the product.

**2. How do you catch old images passed off as new?**
Every incident visual's posted date is compared (in IST) with the incident date; earlier means `OLD_EVENT`, rejected with an explanation. An incident visual with no date can never be better than 🟡. The incident date comes from the script and a calendar (we caught and fixed a "Thursday" mis-read today); anything outside a 2-day window falls back to "today". We also search only from the incident date.
*Limit:* a re-uploaded old image with a fresh date would pass the date check; vision/reverse-image checks are the next step.

**3. Why is NC (non-commercial) 🟡, not rejected?**
Magicroll's customers are commercial, so CC-NC is not safe to use as-is, but it is not clearly forbidden in every case (e.g. some editorial/fair-dealing decisions, or the owner can be asked). 🟡 hands the call to a human editor with the reason and a credit line, and records who approved it.

**4. What if an API fails?**
It is skipped and shown as skipped, with the reason (no key, timeout, rate-limited). Nothing is mocked. With only the LLM key, Openverse + Wikimedia still give a valid result. The LLM itself falls back across models, can fail over to a second provider (Anthropic, if a key is set), and backs off on rate limits; identical scripts are served from a 60-minute cache. We saw all three failure modes and the app handled them.

**5. How does Magicroll make money?**
Pay-per-run in credits (hypothesis: ~2 credits ≈ ₹20 on Spark; our cost ≈ ₹3–5 per run, so ~75–80% gross margin) and an included quota + audit/approvals on Enterprise. The Enterprise sale is to the editor/legal head (liability and audit trail), which is where the budget is. Numbers are hypotheses to validate (see `pricing.md`).

**6. How does it integrate?**
`POST /api/v1/assets` returns versioned JSON (`schema_version: 1.0`); the UI uses the same endpoint. `magicroll_assets.json` is the export contract (visuals, credit lines, use_mode, approvals, rejected, sources). `/?embed=1` is a compact panel for an iframe in the editor. An optional Slack webhook announces finished runs. Nothing is ever published automatically.

**7. What is the wedge?**
Regional digital news desks already on Magicroll for bulletins: daily pain, no new workflow, an approver (P3) in the same company, and Hindi/Kannada already tested on same-day stories. Then creators via a free rights-checker and tutorials.

**8. What would you build next?**
(1) A higher YouTube API quota for production (the connector is live-verified, but the default 10,000 units/day allows only ~100 searches a day); (2) reverse-image/first-seen checks for re-uploaded old images; (3) per-desk blocklists/allowlists and policy presets for legal heads; (4) direct timeline insertion in the Magicroll editor with credit lines burned into the end card; (5) more regional-language query tuning, based on beta feedback.

### Hard ones, honest answers
- *"Isn't this just image search?"* No. The value is the **rules, rejections and audit trail**; search is the easy part.
- *"Can you guarantee no strike?"* No. Labels are indicative, not legal advice, and a human reviews every visual. We reduce the risk and prove diligence.
- *"What about X/Instagram eyewitness posts?"* Our web-search provider returned no X/Instagram/Facebook posts for today's incidents (only YouTube and Telegram). We link, never download or re-host. Direct platform connectors are on the roadmap.
