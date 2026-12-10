# metrics.md

## North star
**% of Magicroll news videos published with ≥1 Internet Asset.** (Measures real adoption inside the workflow, not just trials.)

## Activation
**First run → first exported video** (exported `magicroll_assets.json` or credits copied into a published video). Target to learn: median hours from first run to first export.

## Ops metrics the product already shows (per run)
| Metric | Where | Why it matters |
|---|---|---|
| Time to final list | Run dashboard | Speed promise for P1 |
| % of kept list safe without review (🟢+🔵) | Run dashboard | Trust and time saved |
| Rejection reasons mix | Run dashboard | Where sources are weak; what editors are protected from |
| Source health per run | Strip | Reliability story for P3 |
| LLM calls + ₹ cost | Run dashboard | Unit economics |
| **Review turnaround** (🟡 created → approved) | Approvals log (`approved_at`) | Does the human gate slow the desk? |

## Diagnosis table (what to change when it does not work)
| What you see | Re-run this dial |
|---|---|
| Nobody replies | **Messaging / channel** (wrong hook or wrong place) |
| They reply but do not convert | **Value prop** (not painful enough, or not believed: show their own story live) |
| They convert but do not use it | **ICP** (wrong segment or wrong persona as buyer) |
| It worked once but does not repeat | Re-run one dial, starting with **channel** (is it embedded in the daily workflow?) and **value prop** (is it saving time every day?) |

## Guardrail metrics
False-positive rate (editor overrides a rejection); false-negative rate (editor flags a kept visual as unusable); % runs with ≥1 skipped source.
