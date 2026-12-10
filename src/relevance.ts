import { generateJSON } from "./llm.js";
import type { Run } from "./trace.js";
import type { Candidate, Understanding } from "./types.js";

const SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: { type: "OBJECT", properties: { id: { type: "STRING" }, relevant: { type: "BOOLEAN" }, reason: { type: "STRING" } }, required: ["id", "relevant", "reason"] },
    },
  },
  required: ["items"],
};

const SYSTEM = `You screen web results for a news-video editor. For each item decide if it is a post or page that reports or shows THIS SPECIFIC incident (same event, same place, same day).
Not relevant: a different incident, a general news bulletin or live-stream, an index/feed/listing page, a press release about something else, an unrelated language/country, a generic channel page.
Judge only from the title, owner and snippet given. If you cannot tell, answer relevant=false. "reason" is one short sentence.`;

/**
 * Reject-only relevance screen for incident-track items found by neural web search (Exa).
 * One LLM call for the whole batch. Returns a Map id -> {relevant, reason}, or null when the check could not run.
 */
export async function screenIncidentItems(run: Run, story: Understanding, items: Candidate[]): Promise<Map<string, { relevant: boolean; reason: string }> | null> {
  if (!items.length) return new Map();
  try {
    const list = items.slice(0, 40).map((c) => ({ id: c.id, platform: c.platform, owner: c.owner, title: c.title.slice(0, 140), snippet: (c.description ?? "").slice(0, 200), posted: c.posted_at }));
    const out = await generateJSON<{ items?: { id: string; relevant: boolean; reason: string }[] }>(run, {
      purpose: "screen incident items",
      system: SYSTEM,
      prompt: `Incident: ${story.summary_en}\nWhere: ${story.where ?? "unknown"}\nWhen: ${story.when ?? "unknown"}\n\nItems:\n${JSON.stringify(list)}`,
      schema: SCHEMA,
      timeoutMs: 20000,
    });
    const m = new Map<string, { relevant: boolean; reason: string }>();
    for (const r of out.items ?? []) m.set(String(r.id), { relevant: !!r.relevant, reason: String(r.reason ?? "").slice(0, 160) });
    return m;
  } catch (e) {
    run.event("verify", `incident relevance screen failed (${(e as Error).message.slice(0, 80)}); web results can only be 🟡`);
    return null;
  }
}
