import { config, incidentWindowStartIso } from "../config.js";
import { fetchJson } from "../http.js";
import type { Candidate, QuerySpec, Track } from "../types.js";
import { id } from "./openverse.js";

// Flickr licence ids we accept: 4 CC BY, 5 CC BY-SA, 9 CC0, 10 Public Domain Mark. NC/ND/ARR ids are never requested.
export const FLICKR_LICENCES: Record<string, string> = {
  "4": "CC BY 2.0", "5": "CC BY-SA 2.0", "9": "CC0 1.0", "10": "Public Domain Mark 1.0",
};
const LICENCE_URL: Record<string, string> = {
  "4": "https://creativecommons.org/licenses/by/2.0/", "5": "https://creativecommons.org/licenses/by-sa/2.0/",
  "9": "https://creativecommons.org/publicdomain/zero/1.0/", "10": "https://creativecommons.org/publicdomain/mark/1.0/",
};

interface FlickrPhoto {
  id: string; owner: string; ownername?: string; title?: string; license?: string; datetaken?: string; dateupload?: string;
  description?: { _content?: string }; tags?: string; url_l?: string; url_m?: string; width_l?: string | number; height_l?: string | number;
}
interface FlickrResp { stat?: string; message?: string; photos?: { photo?: FlickrPhoto[] } }

/** Map Flickr rows to candidates. Exported for a fixture test; only rows with an accepted licence id are kept. */
export function mapFlickr(rows: FlickrPhoto[], q: QuerySpec, track: Track): Candidate[] {
  const out: Candidate[] = [];
  for (const p of rows) {
    const lic = FLICKR_LICENCES[String(p.license)];
    if (!lic) continue;
    const upload = p.dateupload ? new Date(Number(p.dateupload) * 1000).toISOString() : null;
    out.push({
      id: "fl_" + id(p.id),
      kind: "image",
      track,
      preview_url: p.url_l ?? p.url_m ?? null,
      media_url: p.url_l ?? p.url_m ?? null,
      source_url: `https://www.flickr.com/photos/${p.owner}/${p.id}`,
      platform: "Flickr",
      owner: p.ownername?.trim() || null,
      posted_at: upload,
      posted_at_basis: upload ? "upload" : null,
      licence_raw: lic,
      licence_url: LICENCE_URL[String(p.license)] ?? null,
      title: (p.title ?? "").trim() || "(untitled photo)",
      description: [(p.description?._content ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), p.tags ? `Tags: ${p.tags}` : ""].filter(Boolean).join(" ").slice(0, 200) || null,
      width: p.width_l ? Number(p.width_l) : null,
      height: p.height_l ? Number(p.height_l) : null,
      found_via: { source: "Flickr", query: q.q, line_id: q.line_id },
      script_line_id: q.line_id,
      trace: [],
    });
  }
  return out;
}

/** Flickr photos under CC BY / BY-SA / CC0 / PDM only. Incident queries are limited to uploads since 00:00 IST on the incident date. Needs FLICKR_API_KEY. */
export async function searchFlickr(q: QuerySpec, track: Track, incidentDate: string | null = null): Promise<{ items: Candidate[]; ms: number; cached: boolean }> {
  const p = new URLSearchParams({
    method: "flickr.photos.search", api_key: config.flickrKey!, format: "json", nojsoncallback: "1", text: q.q, license: "4,5,9,10",
    sort: "relevance", per_page: "12", content_types: "0", safe_search: "1", extras: "license,owner_name,date_upload,date_taken,description,tags,url_l,url_m",
  });
  if (track === "incident") p.set("min_upload_date", String(Math.floor(new Date(incidentWindowStartIso(incidentDate)).getTime() / 1000)));
  const r = await fetchJson<FlickrResp>(`https://api.flickr.com/services/rest/?${p}`, { cacheable: true });
  if (r.json.stat && r.json.stat !== "ok") throw new Error(`Flickr: ${r.json.message ?? r.json.stat}`);
  return { items: mapFlickr(r.json.photos?.photo ?? [], q, track), ms: r.ms, cached: r.cached };
}
