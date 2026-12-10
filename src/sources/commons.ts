import { fetchJson } from "../http.js";
import type { Candidate, QuerySpec } from "../types.js";
import { id } from "./openverse.js";

interface Meta {
  value?: string;
}
interface CommonsPage {
  pageid: number;
  title: string;
  imageinfo?: {
    url?: string;
    thumburl?: string;
    descriptionurl?: string;
    timestamp?: string;
    user?: string;
    width?: number;
    height?: number;
    mime?: string;
    extmetadata?: Record<string, Meta | undefined>;
  }[];
}
interface CommonsResp {
  query?: { pages?: CommonsPage[] };
}

const stripHtml = (s: string | undefined | null) =>
  (s ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Wikimedia Commons search (File: namespace). Context track. No key required. */
export async function searchCommons(q: QuerySpec, limit = 8): Promise<{ items: Candidate[]; ms: number; cached: boolean }> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    generator: "search",
    gsrsearch: `${q.q} filetype:bitmap`,
    gsrnamespace: "6",
    gsrlimit: String(limit),
    prop: "imageinfo",
    iiprop: "url|extmetadata|timestamp|user|size|mime",
    iiurlwidth: "800",
  });
  const { json, ms, cached } = await fetchJson<CommonsResp>(`https://commons.wikimedia.org/w/api.php?${params}`, {
    cacheable: true,
    headers: { "Api-User-Agent": "MagicrollInternetAssets/0.1 (hackathon prototype)" },
  });
  const items: Candidate[] = [];
  for (const p of json.query?.pages ?? []) {
    const ii = p.imageinfo?.[0];
    if (!ii?.descriptionurl) continue;
    if (ii.mime && !/^image\/(jpeg|png|webp)$/.test(ii.mime)) continue;
    const m = ii.extmetadata ?? {};
    const owner = stripHtml(m.Artist?.value) || stripHtml(m.Credit?.value) || ii.user || null;
    const licName = stripHtml(m.LicenseShortName?.value);
    const usage = stripHtml(m.UsageTerms?.value);
    items.push({
      id: "wc_" + id(String(p.pageid)),
      kind: "image",
      track: "context",
      preview_url: ii.thumburl ?? ii.url ?? null,
      media_url: ii.url ?? null,
      source_url: ii.descriptionurl,
      platform: "Wikimedia Commons",
      owner,
      posted_at: ii.timestamp ?? null, // Commons upload time (not the photo's capture date)
      posted_at_basis: ii.timestamp ? "upload" : null,
      licence_raw: licName || usage || null,
      licence_url: stripHtml(m.LicenseUrl?.value) || null,
      title: p.title.replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, ""),
      description: stripHtml(m.ImageDescription?.value).slice(0, 220) || null,
      width: ii.width ?? null,
      height: ii.height ?? null,
      found_via: { source: "Wikimedia Commons", query: q.q, line_id: q.line_id },
      script_line_id: q.line_id,
      trace: [],
    });
  }
  return { items, ms, cached };
}
