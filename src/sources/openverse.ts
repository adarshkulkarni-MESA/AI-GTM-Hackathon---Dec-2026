import { createHash } from "node:crypto";
import { fetchJson } from "../http.js";
import type { Candidate, QuerySpec } from "../types.js";

interface OvItem {
  id: string;
  title?: string | null;
  foreign_landing_url?: string;
  url?: string;
  thumbnail?: string;
  creator?: string | null;
  license?: string;
  license_version?: string | null;
  license_url?: string | null;
  provider?: string;
  source?: string;
  width?: number | null;
  height?: number | null;
  tags?: { name: string }[];
}
interface OvResp {
  results?: OvItem[];
}

export const id = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 12);

/** Openverse images search. Context track. No key required. */
export async function searchOpenverse(q: QuerySpec, pageSize = 8): Promise<{ items: Candidate[]; ms: number; cached: boolean }> {
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q.q)}&page_size=${pageSize}&mature=false`;
  const { json, ms, cached } = await fetchJson<OvResp>(url, { cacheable: true });
  const items: Candidate[] = [];
  for (const r of json.results ?? []) {
    if (!r.foreign_landing_url || !(r.thumbnail || r.url)) continue; // no landing page = cannot be attributed
    const lic = r.license ? `${r.license.toUpperCase()}${r.license_version ? " " + r.license_version : ""}` : null;
    items.push({
      id: "ov_" + id(r.id),
      kind: "image",
      track: "context",
      preview_url: r.thumbnail ?? r.url ?? null,
      media_url: r.url ?? null,
      source_url: r.foreign_landing_url,
      platform: `Openverse / ${r.source ?? r.provider ?? "unknown"}`,
      owner: r.creator?.trim() || null,
      posted_at: null, // Openverse exposes no upload/creation date; we do not guess
      posted_at_basis: null,
      licence_raw: lic,
      licence_url: r.license_url ?? null,
      title: (r.title ?? "").trim() || "(untitled)",
      description: r.tags?.length ? "Tags: " + r.tags.slice(0, 6).map((t) => t.name).join(", ") : null,
      width: r.width ?? null,
      height: r.height ?? null,
      found_via: { source: "Openverse", query: q.q, line_id: q.line_id },
      script_line_id: q.line_id,
      trace: [],
    });
  }
  return { items, ms, cached };
}
