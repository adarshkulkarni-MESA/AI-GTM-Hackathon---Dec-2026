import { config, incidentWindowStartIso } from "../config.js";
import { fetchJson } from "../http.js";
import type { Candidate, QuerySpec, Track } from "../types.js";
import { id } from "./openverse.js";

interface SearchResp {
  items?: { id?: { videoId?: string } }[];
}
interface VideoResp {
  items?: {
    id: string;
    status?: { license?: string; embeddable?: boolean };
    snippet?: { title?: string; description?: string; channelTitle?: string; channelId?: string; publishedAt?: string; thumbnails?: Record<string, { url: string; width?: number; height?: number }> };
  }[];
}

/**
 * YouTube Creative Commons videos. The search filter is a hint; videos.list confirms the licence
 * before anything is returned (status.license must be "creativeCommon").
 * Incident queries are limited to videos published since today 00:00 IST; context queries are not.
 */
export async function searchYouTube(q: QuerySpec, track: Track, incidentDate: string | null = null): Promise<{ items: Candidate[]; ms: number; cached: boolean }> {
  const key = config.youtubeKey!;
  const params = new URLSearchParams({ part: "snippet", type: "video", videoLicense: "creativeCommon", q: q.q, regionCode: "IN", maxResults: "6", key });
  if (track === "incident") params.set("publishedAfter", incidentWindowStartIso(incidentDate));
  const t0 = Date.now();
  const s = await fetchJson<SearchResp>(`https://www.googleapis.com/youtube/v3/search?${params}`, { cacheable: true });
  const ids = (s.json.items ?? []).map((i) => i.id?.videoId).filter((x): x is string => !!x);
  if (!ids.length) return { items: [], ms: Date.now() - t0, cached: s.cached };
  const v = await fetchJson<VideoResp>(`https://www.googleapis.com/youtube/v3/videos?part=status,snippet&id=${ids.join(",")}&key=${key}`, { cacheable: true });
  const items: Candidate[] = [];
  for (const it of v.json.items ?? []) {
    if (it.status?.license !== "creativeCommon") continue; // confirm, never trust the search filter alone
    const sn = it.snippet ?? {};
    const th = sn.thumbnails?.high ?? sn.thumbnails?.medium ?? sn.thumbnails?.default;
    items.push({
      id: "yt_" + id(it.id),
      kind: "video",
      track,
      preview_url: th?.url ?? null,
      media_url: `https://www.youtube.com/watch?v=${it.id}`,
      source_url: `https://www.youtube.com/watch?v=${it.id}`,
      platform: "YouTube (Creative Commons)",
      owner: sn.channelTitle?.trim() || null,
      posted_at: sn.publishedAt ?? null,
      posted_at_basis: sn.publishedAt ? "published" : null,
      licence_raw: "CC BY (YouTube Creative Commons)",
      licence_url: "https://support.google.com/youtube/answer/2797468",
      title: (sn.title ?? "").trim() || "(untitled video)",
      description: (sn.description ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || null,
      width: th?.width ?? null,
      height: th?.height ?? null,
      found_via: { source: "YouTube", query: q.q, line_id: q.line_id },
      script_line_id: q.line_id,
      trace: [{ t: 0, step: "search", msg: "YouTube videos.list confirmed status.license = creativeCommon" }],
    });
  }
  return { items, ms: Date.now() - t0, cached: s.cached && v.cached };
}

interface SearchSnippetResp {
  items?: { id?: { videoId?: string }; snippet?: { title?: string; description?: string; channelTitle?: string; publishedAt?: string; thumbnails?: Record<string, { url: string; width?: number; height?: number }> } }[];
}

/**
 * Incident track, ANY licence: videos published since 00:00 IST on the incident date. These are social posts, so the rule engine
 * can only ever make them 🟡 link-only (R4), and it rejects news channels / agencies (R0b/R0c). The value is finding official
 * fire-service, police and citizen uploads that an editor can ask permission for. One search call (100 quota units), no videos.list.
 */
export async function searchYouTubeLinks(q: QuerySpec, incidentDate: string | null): Promise<{ items: Candidate[]; ms: number; cached: boolean }> {
  const params = new URLSearchParams({ part: "snippet", type: "video", q: q.q, regionCode: "IN", maxResults: "10", order: "date", publishedAfter: incidentWindowStartIso(incidentDate), key: config.youtubeKey! });
  const t0 = Date.now();
  const s = await fetchJson<SearchSnippetResp>(`https://www.googleapis.com/youtube/v3/search?${params}`, { cacheable: true });
  const items: Candidate[] = [];
  for (const it of s.json.items ?? []) {
    const vid = it.id?.videoId;
    if (!vid) continue;
    const sn = it.snippet ?? {};
    const th = sn.thumbnails?.high ?? sn.thumbnails?.medium ?? sn.thumbnails?.default;
    items.push({
      id: "ytl_" + id(vid),
      kind: "social_link",
      track: "incident",
      preview_url: th?.url ?? null,
      media_url: null,
      source_url: `https://www.youtube.com/watch?v=${vid}`,
      platform: "YouTube",
      owner: sn.channelTitle?.trim() || null,
      posted_at: sn.publishedAt ?? null,
      posted_at_basis: sn.publishedAt ? "published" : null,
      licence_raw: null,
      licence_url: null,
      title: (sn.title ?? "").replace(/&amp;|&#39;|&quot;/g, (m) => ({ "&amp;": "&", "&#39;": "'", "&quot;": '"' })[m]!).trim() || "(untitled video)",
      description: (sn.description ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || null,
      width: th?.width ?? null,
      height: th?.height ?? null,
      found_via: { source: "YouTube", query: q.q, line_id: q.line_id },
      script_line_id: q.line_id,
      trace: [{ t: 0, step: "search", msg: "YouTube search (any licence), posted since the incident date: link-only candidate" }],
    });
  }
  return { items, ms: Date.now() - t0, cached: s.cached };
}
