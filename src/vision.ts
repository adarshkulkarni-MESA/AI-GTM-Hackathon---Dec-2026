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
- relevant/relevance (0 to 1): does the image plausibly illustrate the script line / story as CONTEXT (right place or kind of object) or as the incident itself? Unrelated subject = low.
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

/** Vision check for ONE image (the pipeline calls it for the top 5 only). Returns null + a reason when it cannot run. */
export async function visionCheck(run: Run, c: Candidate, story: Understanding): Promise<{ v: Vision | null; why: string | null }> {
  if (!c.preview_url) return { v: null, why: "no preview image to inspect" };
  try {
    const img = await fetchImage(c.preview_url);
    const line = story.lines.find((l) => l.id === c.script_line_id);
    const v = await generateJSON<Vision>(run, {
      purpose: `vision ${c.id}`,
      system: SYSTEM,
      prompt: `Story: ${story.summary_en}\nScript line this image should illustrate: ${line?.english ?? "(none)"}\nTrack: ${c.track}. Image title from source: "${c.title}".`,
      schema: VISION_SCHEMA,
      images: [img],
      timeoutMs: 15000,
    });
    const rel = Math.min(1, Math.max(0, Number(v.relevance) || 0));
    return {
      v: {
        relevant: !!v.relevant,
        relevance: rel,
        watermark: !!v.watermark,
        watermark_text: v.watermark_text ?? null,
        likely_ai: !!v.likely_ai,
        clarity: Math.min(5, Math.max(1, Math.round(Number(v.clarity) || 3))),
        description: String(v.description ?? "").slice(0, 200),
        note: v.note ?? null,
      },
      why: null,
    };
  } catch (e) {
    return { v: null, why: e instanceof Error ? e.message : String(e) };
  }
}
