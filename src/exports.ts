import { config } from "./config.js";
import { DISCLAIMER, type AssetsResult } from "./pipeline.js";
import { LABEL_EMOJI } from "./rules.js";
import type { RunSnapshot } from "./types.js";

/** magicroll_assets.json: the integration contract. Unapproved 🟡 items are held back (nothing risky ships on its own). */
export function magicrollContract(r: AssetsResult) {
  const usable = r.visuals.filter((v) => v.label !== "yellow" || v.approved_by);
  return {
    schema_version: "1.0",
    run_id: r.run_id,
    story: { summary: r.story.summary, where: r.story.where, when: r.story.when, language: r.story.language },
    visuals: usable.map((v) => ({
      id: v.id,
      track: v.track,
      label: v.label,
      use_mode: v.use_mode,
      media_url: v.media_url,
      source_url: v.source_url,
      owner: v.owner,
      credit_line: v.credit_line,
      script_line_id: v.script_line_id,
      description: v.ai_description ?? (v.description && !v.description.startsWith("Tags:") ? v.description : v.title),
      approved_by: v.approved_by,
      approved_at: v.approved_at,
    })),
    rejected: r.rejected.map((x) => ({ source_url: x.source_url, owner: x.owner, reason_code: x.reason_code, explanation: x.explanation })),
    sources: r.sources.map((s) => ({ name: s.name, status: s.status, count: s.count, ms: s.ms })),
    pending_review_count: r.visuals.length - usable.length,
    disclaimer: DISCLAIMER,
  };
}

const q = (s: unknown) => `"${String(s ?? "").replace(/"/g, '""')}"`;
export function csv(r: AssetsResult): string {
  const head = ["rank", "id", "track", "label", "use_mode", "title", "owner", "platform", "posted_at", "licence", "credit_line", "source_url", "media_url", "script_line_id", "approved_by", "approved_at"];
  const rows = r.visuals.map((v) => [v.rank, v.id, v.track, v.label, v.use_mode, v.title, v.owner, v.platform, v.posted_at, v.licence_raw, v.credit_line, v.source_url, v.media_url, v.script_line_id, v.approved_by, v.approved_at].map(q).join(","));
  return [head.join(","), ...rows].join("\n") + "\n";
}

/** Audit report for the editor / legal head: what was used, what was rejected and why, who approved each 🟡 and when. */
export function auditMarkdown(r: AssetsResult, snap: RunSnapshot, script: string): string {
  const L: string[] = [];
  L.push(`# Internet Assets audit report`, ``, `- Run: \`${r.run_id}\``, `- Generated: ${r.generated_at}`, `- Story: ${r.story.summary}`, `- Where / when: ${r.story.where ?? "n/a"} / ${r.story.when ?? "n/a"} (incident date used: ${r.story.incident_date}${r.story.incident_date_assumed ? ", assumed" : ""})`, `- Language: ${r.story.language}`, `- Time to final list: ${r.run.total_ms ? (r.run.total_ms / 1000).toFixed(1) + " s" : "n/a"}`, `- LLM: ${r.run.llm.calls} calls via ${r.run.llm.provider}/${r.run.llm.model}, est. ₹${r.run.llm.cost_inr_est}`, ``, `> ${DISCLAIMER}`, ``);
  L.push(`## Script`, ``, "```", script.trim(), "```", ``);
  L.push(`## Sources`, ``, `| Source | Track | Status | Results | ms | Note |`, `|---|---|---|---|---|---|`, ...r.sources.map((s) => `| ${s.name} | ${s.track} | ${s.status} | ${s.count} | ${s.ms} | ${s.note ?? ""} |`), ``);
  L.push(`## Visuals used (${r.visuals.length})`, ``);
  for (const v of r.visuals) {
    L.push(`### ${v.rank}. ${LABEL_EMOJI[v.label]} ${v.label_name}: ${v.title}`, `- Track: ${v.track} · Kind: ${v.kind} · Use mode: ${v.use_mode}`, `- Owner: ${v.owner ?? "unknown"} · Platform: ${v.platform} · Posted: ${v.posted_at ?? "unknown"}`, `- Licence reported: ${v.licence_raw ?? "none"}`, `- Credit line: ${v.credit_line}`, `- Source: ${v.source_url}`, `- Rule: ${v.rule}. ${v.reason}`);
    if (v.label === "yellow") L.push(`- **Approval:** ${v.approved_by ? `approved by ${v.approved_by} at ${v.approved_at}` : "NOT approved. Must not be used until an editor approves."}`);
    L.push(`- Decision trace:`, ...v.trace.map((t) => `  - [${(t.t / 1000).toFixed(1)}s] ${t.msg}`), ``);
  }
  L.push(`## Rejected (${r.rejected.length})`, ``, `| Reason | Title | Owner | Source | Explanation |`, `|---|---|---|---|---|`, ...r.rejected.map((x) => `| ${x.reason_code} | ${x.title.replace(/\|/g, "/")} | ${x.owner ?? "unknown"} | ${x.source_url} | ${x.explanation.replace(/\|/g, "/")} |`), ``);
  if (r.evidence.length) L.push(`## Evidence the incident is real (articles; never used as visuals)`, ``, ...r.evidence.map((e) => `- ${e.title} (${e.domain}${e.published ? ", " + e.published : ""}) ${e.url}`), ``);
  if (r.permission_requests?.length) L.push(`## Permission-request drafts (no openly usable incident visual was found)`, ``, ...r.permission_requests.flatMap((p) => [`### To: ${p.to}`, `- How to reach: ${p.how_to_reach}`, `- Item: ${p.item_url}`, ``, "```", `Subject: ${p.subject}`, ``, p.body, "```", ``]));
  L.push(`## Run trace`, ``, ...snap.trace.map((t) => `- [${(t.t / 1000).toFixed(2)}s] ${t.step}: ${t.msg}`), ``);
  return L.join("\n");
}

export function auditHtml(md: string): string {
  const esc = md.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  return `<!doctype html><meta charset="utf-8"><title>Internet Assets audit report</title><style>body{font:13px/1.5 ui-monospace,Menlo,monospace;max-width:960px;margin:24px auto;padding:0 16px}pre{white-space:pre-wrap;word-break:break-word}@media print{body{margin:0}}</style><pre>${esc}</pre>`;
}

/** Optional Slack ping when a run finishes. Nothing is ever published automatically. */
export async function notifySlack(r: AssetsResult, openUrl: string): Promise<void> {
  if (!config.slackWebhook) return;
  const s = r.stats;
  const text = `🗞 ${r.story.summary.slice(0, 80)} · ${s.ready} ready · ${s.needs_review} need review · ${s.rejected} rejected · ${((r.run.total_ms ?? 0) / 1000).toFixed(0)} s → <${openUrl}|open>`;
  try {
    await fetch(config.slackWebhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
  } catch {
    /* a Slack outage must never fail a run */
  }
}
