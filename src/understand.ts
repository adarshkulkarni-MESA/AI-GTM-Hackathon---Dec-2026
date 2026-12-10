import { todayIST } from "./config.js";

/** Weekday calendar for the last 7 days (IST) so "Thursday"/"last night" resolve to a real date. */
function calendar(now = new Date()): string {
  const out: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getTime() - i * 86400000);
    const day = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", weekday: "long" }).format(d);
    out.push(`${day}=${todayIST(d)}${i === 0 ? " (today)" : ""}`);
  }
  return out.join(", ");
}
import { generateJSON } from "./llm.js";
import type { Run } from "./trace.js";
import type { QuerySpec, ScriptLine, Understanding } from "./types.js";

const str = { type: "STRING" };
const strNull = { type: "STRING", nullable: true };
const strArr = { type: "ARRAY", items: str };
const querySchema = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: { q: str, lang: str, line_id: { type: "INTEGER", nullable: true } },
    required: ["q", "lang"],
  },
};

export const UNDERSTAND_SCHEMA = {
  type: "OBJECT",
  properties: {
    language: str,
    language_code: str,
    summary_en: str,
    what: strNull,
    where: strNull,
    when: strNull,
    incident_date: strNull,
    people: strArr,
    orgs: strArr,
    objects: strArr,
    lines: {
      type: "ARRAY",
      items: { type: "OBJECT", properties: { id: { type: "INTEGER" }, original: str, english: str }, required: ["id", "original", "english"] },
    },
    incident_queries: querySchema,
    context_queries: querySchema,
    official_bodies: strArr,
  },
  required: ["language", "language_code", "summary_en", "lines", "incident_queries", "context_queries"],
};

const SYSTEM = `You are the story-understanding step of a news-visuals agent for an Indian video platform.
You read a breaking-news script (any Indian language, or English) and return strict JSON.
Rules:
- Use ONLY facts present in the script. Never add names, numbers, causes or places that are not in it. If something is not stated, return null (or an empty list).
- "where" is a concise place name (city/locality/landmark, at most 8 words), not a full sentence.
- "when" is the time exactly as the script states it (e.g. "this morning", "10 Dec 2026"); null if absent.
- "incident_date" is YYYY-MM-DD: the date the incident happened. Resolve "today", "this morning", "last night" etc. against today's date given in the prompt; use an explicit date if the script has one; null if you cannot tell. Never guess.
- Split the script into numbered lines (ids start at 1). Keep "original" verbatim; "english" is a faithful translation.
- incident_queries (3 to 5): searches for visuals OF THIS INCIDENT (people, scene, official statements, eyewitness posts). Mix English and the script's own language. Each query is 2 to 3 words (4 at most): the most distinctive nouns only, e.g. "KR Market Bengaluru", "Bengaluru fire". Image libraries use strict matching, so longer queries return nothing. Never add filler words such as "visuals", "images", "stock", "photo", "today" or "incident".
- context_queries (4 to 6): searches for CONTEXT visuals that are not the incident itself: the place, landmarks, the kind of building or vehicle, emergency services, equipment. Use English for the place/object names plus at most one in the original language. Also 2 to 3 words each, e.g. "fire engine India", "Bengaluru traffic police". Do not describe the incident as if a photo of it were certain to exist.
- Set line_id on every query to the script line it best illustrates (or null).
- official_bodies: government or official bodies that would publish about this (fire services, police, municipal body, ministry), only if implied by the script.`;

function arr(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(x ?? "").trim()).filter(Boolean) : [];
}
function queries(v: unknown, fallbackLang: string): QuerySpec[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: QuerySpec[] = [];
  for (const x of v as Record<string, unknown>[]) {
    const q = String(x?.q ?? "").trim();
    if (!q || seen.has(q.toLowerCase())) continue;
    seen.add(q.toLowerCase());
    const lid = Number(x?.line_id);
    out.push({ q, lang: String(x?.lang ?? fallbackLang).trim() || fallbackLang, line_id: Number.isInteger(lid) && lid > 0 ? lid : null });
  }
  return out;
}

export async function understand(run: Run, script: string, languageHint?: string): Promise<Understanding> {
  const raw = await generateJSON<Record<string, unknown>>(run, {
    purpose: "understand script",
    system: SYSTEM,
    prompt: `Today's date in India: ${todayIST()}. Calendar (IST): ${calendar()}. A weekday name in the script means the most recent such day INCLUDING today (so a script saying "on Thursday" written on a Thursday means today). "Last night" / "Wednesday night" means the evening of that calendar date.${languageHint ? ` The user says the script language is: ${languageHint}.` : ""}\n\nSCRIPT:\n"""\n${script}\n"""`,
    schema: UNDERSTAND_SCHEMA,
  });
  const code = String(raw.language_code ?? "en").trim() || "en";
  const lines: ScriptLine[] = (Array.isArray(raw.lines) ? (raw.lines as Record<string, unknown>[]) : [])
    .map((l, i) => ({ id: Number.isInteger(Number(l?.id)) && Number(l?.id) > 0 ? Number(l.id) : i + 1, original: String(l?.original ?? "").trim(), english: String(l?.english ?? "").trim() }))
    .filter((l) => l.original || l.english);
  const u: Understanding = {
    language: String(raw.language ?? "Unknown"),
    language_code: code,
    summary_en: String(raw.summary_en ?? "").trim(),
    what: raw.what ? String(raw.what) : null,
    where: raw.where ? String(raw.where) : null,
    when: raw.when ? String(raw.when) : null,
    incident_date: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.incident_date ?? "")) ? String(raw.incident_date) : null,
    people: arr(raw.people),
    orgs: arr(raw.orgs),
    objects: arr(raw.objects),
    lines,
    incident_queries: queries(raw.incident_queries, code).slice(0, 5),
    context_queries: queries(raw.context_queries, "en").slice(0, 6),
    official_bodies: arr(raw.official_bodies),
  };
  if (!u.summary_en || u.context_queries.length === 0) throw new Error("Understand step returned no summary or no context queries");
  run.event("understand", `detected ${u.language}; ${u.lines.length} lines; ${u.incident_queries.length} incident + ${u.context_queries.length} context queries`, {
    where: u.where,
    when: u.when,
  });
  return u;
}
