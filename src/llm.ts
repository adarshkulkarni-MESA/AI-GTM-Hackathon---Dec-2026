import { config, llmProvider } from "./config.js";
import { fetchJson, HttpError } from "./http.js";
import type { Run } from "./trace.js";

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
export async function generateJSON<T>(
  run: Run,
  o: { purpose: string; system: string; prompt: string; schema: Record<string, unknown>; timeoutMs?: number },
): Promise<T> {
  const provider = llmProvider();
  if (!provider) throw new NoLlmKeyError();
  const timeoutMs = o.timeoutMs ?? 30000;

  if (provider === "gemini") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent`;
    const call = (thinkingOff: boolean) =>
      fetchJson<GeminiResp>(url, {
        method: "POST",
        timeoutMs,
        headers: { "x-goog-api-key": config.geminiKey! },
        body: {
          systemInstruction: { parts: [{ text: o.system }] },
          contents: [{ role: "user", parts: [{ text: o.prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: o.schema,
            temperature: 0.2,
            ...(thinkingOff ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
          },
        },
      });
    // Thinking is switched off for speed; some models reject that setting, so retry once without it.
    const { json, ms } = await call(true).catch((e) => (e instanceof HttpError && e.status === 400 ? call(false) : Promise.reject(e)));
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    const u = json.usageMetadata;
    run.addLlmUsage("gemini", config.geminiModel, u?.promptTokenCount ?? 0, (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0));
    run.event("understand", `LLM call "${o.purpose}" via gemini/${config.geminiModel}`, { ms, in: u?.promptTokenCount, out: u?.candidatesTokenCount });
    if (!text) throw new HttpError("parse", `LLM returned no text (finishReason=${json.candidates?.[0]?.finishReason ?? "?"})`);
    return parseJsonLoose<T>(text);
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
      messages: [{ role: "user", content: o.prompt }],
    },
  });
  const text = json.content?.filter((c) => c.type === "text").map((c) => c.text ?? "").join("") ?? "";
  run.addLlmUsage("anthropic", config.anthropicModel, json.usage?.input_tokens ?? 0, json.usage?.output_tokens ?? 0);
  run.event("understand", `LLM call "${o.purpose}" via anthropic/${config.anthropicModel}`, { ms });
  return parseJsonLoose<T>(text);
}
