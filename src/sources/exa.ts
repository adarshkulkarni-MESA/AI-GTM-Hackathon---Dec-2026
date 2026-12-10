import { config, incidentWindowStartIso } from "../config.js";
import { fetchJson } from "../http.js";
import { hostOf, isGovHost } from "../rules.js";
import type { Candidate, Evidence, QuerySpec, Understanding } from "../types.js";
import { id } from "./openverse.js";

interface ExaResult {
  id?: string;
  title?: string | null;
  url: string;
  publishedDate?: string | null;
  author?: string | null;
  text?: string | null;
  image?: string | null;
}
interface ExaResp {
  results?: ExaResult[];
}

const SOCIAL: Record<string, string> = {
  "x.com": "X", "twitter.com": "X", "instagram.com": "Instagram", "facebook.com": "Facebook", "fb.watch": "Facebook",
  "threads.net": "Threads", "youtube.com": "YouTube", "youtu.be": "YouTube", "t.me": "Telegram",
};
const SOCIAL_DOMAINS = Object.keys(SOCIAL).filter((d) => !["fb.watch", "youtu.be"].includes(d));
const WIRE_OR_CHANNEL = /(ndtv|aajtak|indiatoday|tv9|republic|zeenews|abplive|news18|timesnow|indiatv|ptinews|aninews|ians|reuters|apnews|afp|thehindu|hindustantimes|timesofindia|indianexpress|deccanherald)/i;

const handleOf = (u: string) => {
  try {
    return new URL(u).pathname.split("/").filter(Boolean)[0]?.replace(/^@/, "") ?? "";
  } catch {
    return "";
  }
};

async function exa(query: string, startIso: string, extra: Record<string, unknown>): Promise<ExaResult[]> {
  const { json } = await fetchJson<ExaResp>("https://api.exa.ai/search", {
    method: "POST",
    headers: { "x-api-key": config.exaKey! },
    body: {
      query,
      type: "auto",
      numResults: 8,
      startPublishedDate: startIso, // 00:00 IST on the incident date (normally today): nothing older can be about this incident
      contents: { text: { maxCharacters: 280 } },
      ...extra,
    },
  });
  return json.results ?? [];
}

export function classifyExa(results: ExaResult[], q: string, line_id: number | null): { cands: Candidate[]; evidence: Evidence[] } {
  const cands: Candidate[] = [];
  const evidence: Evidence[] = [];
  for (const r of results) {
    const host = hostOf(r.url);
    const platform = Object.entries(SOCIAL).find(([d]) => host === d || host.endsWith("." + d))?.[1];
    const base = {
      track: "incident" as const,
      preview_url: r.image ?? null,
      media_url: null,
      source_url: r.url,
      posted_at: r.publishedDate ?? null,
      posted_at_basis: r.publishedDate ? ("published" as const) : null,
      width: null,
      height: null,
      description: (r.text ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || null,
      found_via: { source: "Exa", query: q, line_id },
      script_line_id: line_id,
      trace: [],
    };
    if (platform) {
      const h = handleOf(r.url);
      cands.push({
        ...base,
        id: "ex_" + id(r.url),
        kind: "social_link",
        platform,
        owner: h && !["i", "watch", "hashtag", "share", "p", "reel", "explore"].includes(h.toLowerCase()) ? (platform === "X" || platform === "Instagram" || platform === "Threads" ? `@${h}` : h) : r.author ?? null,
        licence_raw: null,
        licence_url: null,
        title: (r.title ?? "").trim() || `${platform} post`,
      });
    } else if (isGovHost(host)) {
      cands.push({
        ...base,
        id: "ex_" + id(r.url),
        kind: "social_link",
        platform: `Official release · ${host}`,
        owner: r.author?.trim() || (host.includes("pib.gov.in") ? "Press Information Bureau, Government of India" : host),
        licence_raw: "Official government release (.gov.in / .nic.in)",
        licence_url: null,
        title: (r.title ?? "").trim() || `Release on ${host}`,
      });
    } else {
      // News articles are evidence the incident is real. Never visuals.
      evidence.push({ title: (r.title ?? r.url).trim(), url: r.url, domain: host, published: r.publishedDate ?? null, wire_or_channel: WIRE_OR_CHANNEL.test(host) });
    }
  }
  return { cands, evidence };
}

/** Incident track: official releases + social post links + same-day evidence. Needs EXA_API_KEY. */
export async function searchExa(story: Understanding): Promise<{ cands: Candidate[]; evidence: Evidence[]; ms: number; calls: number }> {
  const t0 = Date.now();
  const where = story.where ?? "";
  const startIso = incidentWindowStartIso(story.incident_date);
  const iq = story.incident_queries;
  const jobs: { q: string; line: number | null; extra: Record<string, unknown> }[] = [
    { q: iq[0]?.q ?? `${story.what ?? ""} ${where}`, line: iq[0]?.line_id ?? null, extra: { includeDomains: SOCIAL_DOMAINS } },
    ...(iq[1] ? [{ q: iq[1].q, line: iq[1].line_id, extra: { includeDomains: SOCIAL_DOMAINS } }] : []),
    { q: `${story.official_bodies[0] ?? "official statement"} ${where} ${iq[0]?.q ?? ""}`.trim(), line: null, extra: { includeDomains: ["gov.in", "nic.in", "pib.gov.in"] } },
    // Official fire-service / police / district-administration accounts (posts are 🟡 link-only; nothing is downloaded).
    { q: `${where} fire services police district administration official update ${iq[0]?.q ?? ""}`.trim(), line: null, extra: { includeDomains: SOCIAL_DOMAINS } },
    { q: `${story.what ?? story.summary_en} ${where}`.trim(), line: null, extra: {} }, // evidence: is the incident real and reported today?
  ];
  const settled = await Promise.allSettled(jobs.map((j) => exa(j.q, startIso, j.extra).then((r) => classifyExa(r, j.q, j.line))));
  const ok = settled.filter((s): s is PromiseFulfilledResult<ReturnType<typeof classifyExa>> => s.status === "fulfilled");
  if (!ok.length) throw (settled.find((s) => s.status === "rejected") as PromiseRejectedResult).reason;
  return { cands: ok.flatMap((s) => s.value.cands), evidence: ok.flatMap((s) => s.value.evidence), ms: Date.now() - t0, calls: jobs.length };
}
export type { QuerySpec };
