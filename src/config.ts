import { existsSync } from "node:fs";

// Node 22 reads .env natively; real environment variables win over the file.
if (existsSync(".env")) process.loadEnvFile(".env");

const env = (k: string): string | null => {
  const v = process.env[k];
  return v && v.trim() ? v.trim() : null;
};

export const config = {
  port: Number(env("PORT") ?? 3000),
  geminiKey: env("GEMINI_API_KEY"),
  geminiModel: env("GEMINI_MODEL") ?? "gemini-flash-lite-latest",
  anthropicKey: env("ANTHROPIC_API_KEY"),
  anthropicModel: env("ANTHROPIC_MODEL") ?? "claude-opus-5-5",
  openaiKey: env("OPENAI_API_KEY"),
  exaKey: env("EXA_API_KEY"),
  youtubeKey: env("YOUTUBE_API_KEY"),
  flickrKey: env("FLICKR_API_KEY"),
  slackWebhook: env("SLACK_WEBHOOK_URL"),
  databaseUrl: env("DATABASE_URL"),
  // Cost estimate only. Gemini 2.5 Flash list price (USD per 1M tokens) and an assumed FX rate.
  usdInr: Number(env("USD_INR") ?? 85),
  priceInPerM: Number(env("LLM_PRICE_IN_USD_PER_M") ?? 0.3),
  priceOutPerM: Number(env("LLM_PRICE_OUT_USD_PER_M") ?? 2.5),
  httpTimeoutMs: 8000,
  userAgent: "MagicrollInternetAssets/0.1 (hackathon prototype; rights-aware image search)",
};

/** Which LLM will be used, or null when no key is configured. */
export function llmProvider(): "gemini" | "anthropic" | null {
  if (config.geminiKey) return "gemini";
  if (config.anthropicKey) return "anthropic";
  return null;
}

/** Today's date in India (Asia/Kolkata) as YYYY-MM-DD. */
export function todayIST(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

/** ISO instant of today 00:00 IST. */
export function startOfTodayISTIso(now = new Date()): string {
  return new Date(`${todayIST(now)}T00:00:00+05:30`).toISOString();
}
