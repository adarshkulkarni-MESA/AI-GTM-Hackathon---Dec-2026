import { config, llmProvider } from "./config.js";
import { fetchJson, HttpError } from "./http.js";
import type { Run } from "./trace.js";

// At most 3 LLM calls in flight: back-to-back runs and 5 parallel vision calls otherwise trip per-minute rate limits.
let inflight = 0;
const waiters: (() => void)[] = [];
async function acquire(): Promise<void> {
  if (inflight >= 3) await new Promise<void>((r) => waiters.push(r));
  inflight++;
}
function release(): void {
  inflight--;
  waiters.shift()?.();
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class NoLlmKeyError extends Error {
  constructor() {
    super("No LLM key configured. Set GEMINI_API_KEY (or ANTHROPIC_API_KEY) in .env");
  }
}

interface GeminiResp {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
}
interface AnthropicResp {
  content?: { type: string; text?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number };
}

function parseJsonLoose<T>(text: string): T {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(t) as T;
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1)) as T;
    throw new HttpError("parse", "LLM did not return valid JSON");
  }
}

/**
 * Strict-JSON LLM call. `schema` is a Gemini-style (OpenAPI subset) response schema; for Anthropic
 * it is embedded in the prompt. Usage is booked on the run (calls, tokens, estimated INR).
 */
async function generateJSONInner<T>(
  run: Run,
  o: { purpose: string; system: string; prompt: string; schema: Record<string, unknown>; timeoutMs?: number; images?: { mime: string; data: string }[] },
): Promise<T> {
  const provider = llmProvider();
  if (!provider) throw new NoLlmKeyError();
  const timeoutMs = o.timeoutMs ?? 30000;

  if (provider === "gemini") {
    // Fallback chain: if a model is overloaded (503/429), retired (404) or erroring (5xx), try the next one.
    const chain = [...new Set([config.geminiModel, "gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-3.5-flash"])];
    let lastErr: unknown = null;
    for (const model of chain) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const call = (thinkingOff: boolean) =>
        fetchJson<GeminiResp>(url, {
          method: "POST",
          timeoutMs,
          retries: 0,
          headers: { "x-goog-api-key": config.geminiKey! },
          body: {
            systemInstruction: { parts: [{ text: o.system }] },
            contents: [{ role: "user", parts: [{ text: o.prompt }, ...(o.images ?? []).map((i) => ({ inlineData: { mimeType: i.mime, data: i.data } }))] }],
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema: o.schema,
              temperature: 0.2,
              ...(thinkingOff ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
            },
          },
        });
      try {
        // Thinking is switched off for speed; some models reject that setting, so retry once without it.
        const { json, ms } = await call(true).catch((e) => (e instanceof HttpError && e.status === 400 ? call(false) : Promise.reject(e)));
        const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
        const u = json.usageMetadata;
        run.addLlmUsage("gemini", model, u?.promptTokenCount ?? 0, (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0));
        run.event(o.purpose.startsWith("vision") ? "verify" : "understand", `LLM call "${o.purpose}" via gemini/${model}${model !== chain[0] ? " (fallback)" : ""}`, { ms, in: u?.promptTokenCount, out: u?.candidatesTokenCount });
        if (!text) throw new HttpError("parse", `LLM returned no text (finishReason=${json.candidates?.[0]?.finishReason ?? "?"})`);
        return parseJsonLoose<T>(text);
      } catch (e) {
        lastErr = e;
        const retryable = e instanceof HttpError && (e.kind === "timeout" || e.kind === "network" || e.kind === "rate_limited" || e.kind === "parse" || (e.status ?? 0) >= 500 || e.status === 404);
        run.event(o.purpose.startsWith("vision") ? "verify" : "understand", `LLM model ${model} failed (${(e as Error).message.slice(0, 90)})${retryable && model !== chain[chain.length - 1] ? "; trying next model" : ""}`);
        if (!retryable) throw e;
      }
    }
    throw lastErr;
  }

  // Anthropic (Messages API). Key comes only from the environment.
  const { json, ms } = await fetchJson<AnthropicResp>("https://api.anthropic.com/v1/messages", {
    method: "POST",
    timeoutMs,
    headers: { "x-api-key": config.anthropicKey!, "anthropic-version": "2026-10-21" },
    body: {
      model: config.anthropicModel,
      max_tokens: 4096,
      system: `${o.system}\nReturn ONLY a JSON object matching this schema, no prose:\n${JSON.stringify(o.schema)}`,
      messages: [{ role: "user", content: [...(o.images ?? []).map((i) => ({ type: "image", source: { type: "base64", media_type: i.mime, data: i.data } })), { type: "text", text: o.prompt }] }],
    },
  });
  const text = json.content?.filter((c) => c.type === "text").map((c) => c.text ?? "").join("") ?? "";
  run.addLlmUsage("anthropic", config.anthropicModel, json.usage?.input_tokens ?? 0, json.usage?.output_tokens ?? 0);
  run.event(o.purpose.startsWith("vision") ? "verify" : "understand", `LLM call "${o.purpose}" via anthropic/${config.anthropicModel}`, { ms });
  return parseJsonLoose<T>(text);
}

/** Public entry: limits concurrency and, when every model in the chain is rate-limited, waits and tries the chain again (up to 2 more rounds). */
export async function generateJSON<T>(run: Run, o: Parameters<typeof generateJSONInner>[1]): Promise<T> {
  await acquire();
  try {
    for (let round = 0; ; round++) {
      try {
        return await generateJSONInner<T>(run, o);
      } catch (e) {
        if (round < 2 && e instanceof HttpError && e.kind === "rate_limited") {
          const wait = 12000 * (round + 1);
          run.event(o.purpose.startsWith("vision") ? "verify" : "understand", `LLM rate-limited on every model; waiting ${wait / 1000}s then retrying`);
          await sleep(wait);
          continue;
        }
        throw e;
      }
    }
  } finally {
    release();
  }
}
