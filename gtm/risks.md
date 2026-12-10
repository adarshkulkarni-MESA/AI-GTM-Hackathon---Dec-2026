# risks.md

| Risk | Likelihood / impact | Mitigation (built or planned) |
|---|---|---|
| **Legal:** a label is read as legal advice | Medium / High | Footer on every screen and export: "Rights labels are indicative, not legal advice. A human editor reviews every visual before publishing." Human approval (name + time) is required before a 🟡 appears in the export. Audit report records who approved what. |
| **Legal:** a licence is mis-stated by the source (e.g. Flickr user marks CC wrongly) | Medium / High | We show the licence as reported and link to the source; credit line includes the licence URL. Brand/agency/other-channel owners are rejected by rule. Vision check can only downgrade. Plan: spot-check sample with a lawyer in beta. |
| **Source availability:** an API is down, rate-limited or keyless | High / Medium | Nothing is mocked. Each source shows ✅ / ⏭ / ⚠ in the health strip with the reason. Level 1 still works with only Openverse + Wikimedia. Seen: Gemini throttles bursts (handled with model fallback, back-off, optional Anthropic failover and a 60-minute script-hash cache). |
| **No openly licensed incident visuals exist** (expected) | Certain / Medium | Honest empty state; link-only 🟡 sources and context visuals instead. We say this in the pitch, because it is true. |
| **False positives:** unrelated visual kept | Medium / Medium | Relevance by vision (top 5) + a text-match floor; "Why?" trace; weak items go to Rejected with a reason. Track editor overrides. |
| **False negatives:** good visual wrongly rejected | Medium / Low | Rejected tab shows every rejection with its reason; editors can inspect. Track overrides. |
| **Old image reposted as new** | High / High | `OLD_EVENT` date rule on every incident visual; undated incident items can never exceed 🟡. |
| **LLM misread of the date** | Medium / High | Calendar given to the model; code rejects an incident date outside a 2-day window and falls back to "today". (Found and fixed today: "Thursday" was read as last Thursday.) |
| **Cost / quota at scale** (Exa, YouTube, LLM) | Medium / Medium | LLM calls cut to 3 per run; caching; quota increase plan; per-run pricing in pricing.md. |
| **Privacy:** story text sent to third-party APIs | Medium / Medium | Disclose which providers see the script; offer enterprise option for a private LLM endpoint (planned). |
