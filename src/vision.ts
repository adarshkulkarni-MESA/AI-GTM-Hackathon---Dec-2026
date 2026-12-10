import { config } from "./config.js";
import { HttpError } from "./http.js";
import { generateJSON } from "./llm.js";
import type { Run } from "./trace.js";
import type { Candidate, Understanding, Vision } from "./types.js";

const VISION_SCHEMA = {
  type: "OBJECT",
  properties: {
    relevant: { type: "BOOLEAN" },
    relevance: { type: "NUMBER" },
    watermark: { type: "BOOLEAN" },
    watermark_text: { type: "STRING", nullable: true },
    likely_ai: { type: "BOOLEAN" },
    clarity: { type: "INTEGER" },
    description: { type: "STRING" },
    note: { type: "STRING", nullable: true },
  },
  required: ["relevant", "relevance", "watermark", "likely_ai", "clarity", "description"],
};

const SYSTEM = `You check one candidate image for a news-video editor. Judge only what is visible.
- relevant/relevance (0 to 1). BE STRICT. Rubric: 0.9-1.0 shows this exact incident; 0.7-0.8 same place AND same kind of event or object, usable as B-roll for the script line; 0.5-0.6 the right kind of object or event but a different or unidentifiable place; 0.3 only loosely related; 0.0-0.2 wrong subject. A generic building, office or signboard that does not show the topic of the script line scores at most 0.3. Do not score high just because a place name matches. The image must show the thing that happened (the fire, the crash, the collapse, the crowd) or a close stand-in for it; a building or vehicle of an organisation that merely responded (police headquarters, a police bus, a metro station) is at most 0.3 unless the script line is about that organisation. Wrong subject type (e.g. a steam locomotive or a factory tour for a fire story) = below 0.2. If signage or a landmark clearly shows a DIFFERENT city than the story's, relevance is below 0.3. Company promo footage = below 0.2. Antique, vintage, museum-display, toy or model versions of the object (an old steam fire engine for a modern fire story) = below 0.3. Clearly a foreign country (non-Indian signage, vehicles or architecture) for an Indian story = below 0.3.
- Some inputs are video thumbnails or social-post previews; judge the thumbnail as shown.
- watermark: true only for a visible watermark, stock-agency mark or channel logo overlay (not signage inside the scene). watermark_text: the text if readable.
- likely_ai: true only when there are clear signs of AI generation (melted text, impossible geometry, plastic skin, etc).
- clarity: 1 (unusable blur) to 5 (sharp, well framed).
- description: one factual line of what is visible. Do not guess names or places that are not visible.`;

async function fetchImage(url: string): Promise<{ mime: string; data: string }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), config.httpTimeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": config.userAgent } });
    if (!res.ok) throw new HttpError("http", `image fetch HTTP ${res.status}`, res.status);
    const mime = (res.headers.get("content-type") ?? "").split(";")[0]!.trim();
    if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw new HttpError("http", `unsupported image type ${mime || "unknown"}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 4_000_000) throw new HttpError("http", "image too large for vision check");
    return { mime, data: buf.toString("base64") };
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw new HttpError("timeout", "image fetch timeout");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

const BATCH_SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { id: { type: "STRING" }, ...(VISION_SCHEMA.properties as Record<string, unknown>) },
        required: ["id", "relevant", "relevance", "watermark", "likely_ai", "clarity", "description"],
      },
    },
  },
  required: ["items"],
};

const norm = (v: Vision): Vision => ({
  relevant: !!v.relevant,
  relevance: Math.min(1, Math.max(0, Number(v.relevance) || 0)),
  watermark: !!v.watermark,
  watermark_text: v.watermark_text ?? null,
  likely_ai: !!v.likely_ai,
  clarity: Math.min(5, Math.max(1, Math.round(Number(v.clarity) || 3))),
  description: String(v.description ?? "").slice(0, 200),
  note: v.note ?? null,
});

/**
 * Vision check for the top images in ONE LLM request (a single call keeps us inside per-minute rate limits
 * and cuts latency). Returns a result per candidate id: the verdict, or null plus the reason it could not run.
 */
export async function visionCheckBatch(run: Run, cands: Candidate[], story: Understanding): Promise<Map<string, { v: Vision | null; why: string | null }>> {
  const out = new Map<string, { v: Vision | null; why: string | null }>();
  const fetched = await Promise.all(
    cands.map(async (c) => {
      if (!c.preview_url) return { c, img: null, why: "no preview image to inspect" };
      try {
        try {
          return { c, img: await fetchImage(c.preview_url), why: null };
        } catch (e) {
          // Some thumbnail endpoints refuse server fetches (e.g. HTTP 424): retry once with the direct image URL.
          if (c.kind === "image" && c.media_url && c.media_url !== c.preview_url) return { c, img: await fetchImage(c.media_url), why: null };
          throw e;
        }
      } catch (e) {
        return { c, img: null, why: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
  for (const f of fetched) if (!f.img) out.set(f.c.id, { v: null, why: f.why });
  const ok = fetched.filter((f): f is { c: Candidate; img: { mime: string; data: string }; why: null } => !!f.img);
  if (!ok.length) return out;
  try {
    const desc = ok
      .map((f, i) => {
        const line = story.lines.find((l) => l.id === f.c.script_line_id);
        return `Image ${i + 1}: id="${f.c.id}" track=${f.c.track} kind=${f.c.kind} source title="${f.c.title.slice(0, 100)}" script line to illustrate: ${line?.english ?? "(none)"}`;
      })
      .join("\n");
    const res = await generateJSON<{ items?: (Vision & { id: string })[] }>(run, {
      purpose: `vision batch (${ok.length} images)`,
      system: SYSTEM + "\nYou receive several images in order. Return one entry per image with the id given.",
      prompt: `Story: ${story.summary_en}\nStory location: ${story.where ?? "not stated"}\n\n${desc}`,
      schema: BATCH_SCHEMA,
      images: ok.map((f) => f.img),
      timeoutMs: 30000,
    });
    const byId = new Map((res.items ?? []).map((r) => [String(r.id), r]));
    for (const f of ok) {
      const r = byId.get(f.c.id);
      out.set(f.c.id, r ? { v: norm(r), why: null } : { v: null, why: "vision model returned no verdict for this image" });
    }
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    for (const f of ok) out.set(f.c.id, { v: null, why });
  }
  return out;
}
