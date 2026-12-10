import { config } from "./config.js";

export class HttpError extends Error {
  constructor(
    public kind: "timeout" | "rate_limited" | "http" | "network" | "parse",
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

export interface FetchResult<T> {
  json: T;
  ms: number;
  cached: boolean;
}

// Short-lived cache of real source responses. It protects anonymous API quotas while rehearsing.
// Cache hits are flagged in the source-health strip; they are never presented as fresh.
const cache = new Map<string, { at: number; json: unknown }>();
const CACHE_MS = 10 * 60 * 1000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET/POST JSON with an 8 s timeout and one retry (timeouts, 5xx, network, and a short 429 back-off). */
export async function fetchJson<T>(
  url: string,
  opts: { method?: string; headers?: Record<string, string>; body?: unknown; timeoutMs?: number; retries?: number; cacheable?: boolean } = {},
): Promise<FetchResult<T>> {
  const { method = "GET", headers = {}, body, timeoutMs = config.httpTimeoutMs, retries = 1, cacheable = false } = opts;
  const ckey = `${method} ${url}`;
  if (cacheable) {
    const hit = cache.get(ckey);
    if (hit && Date.now() - hit.at < CACHE_MS) return { json: hit.json as T, ms: 0, cached: true };
  }
  let lastErr: HttpError | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const t0 = Date.now();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method,
        signal: ctl.signal,
        headers: { "User-Agent": config.userAgent, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (res.status === 429) {
        const ra = Number(res.headers.get("retry-after"));
        // Keep the provider's quota message (which quota, which model): it is the difference between "wait a minute" and "daily cap".
        const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").match(/"message":\s*"([^"]{0,260})/)?.[1] ?? "";
        lastErr = new HttpError("rate_limited", `HTTP 429 (rate limited)${detail ? `: ${detail}` : ""}`, 429);
        if (attempt < retries) {
          await sleep(Math.min(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 800, 1500));
          continue;
        }
        throw lastErr;
      }
      if (res.status >= 500) {
        lastErr = new HttpError("http", `HTTP ${res.status}`, res.status);
        if (attempt < retries) continue;
        throw lastErr;
      }
      if (!res.ok) {
        const txt = (await res.text().catch(() => "")).slice(0, 200);
        throw new HttpError("http", `HTTP ${res.status} ${txt}`.trim(), res.status);
      }
      const text = await res.text();
      let json: T;
      try {
        json = JSON.parse(text) as T;
      } catch {
        throw new HttpError("parse", "response was not JSON");
      }
      if (cacheable) cache.set(ckey, { at: Date.now(), json });
      return { json, ms: Date.now() - t0, cached: false };
    } catch (e) {
      if (e instanceof HttpError) {
        if (e.kind === "rate_limited" || e.kind === "parse" || (e.kind === "http" && (e.status ?? 0) < 500)) throw e;
        lastErr = e;
      } else if ((e as Error)?.name === "AbortError") {
        lastErr = new HttpError("timeout", `timeout after ${timeoutMs} ms`);
      } else {
        lastErr = new HttpError("network", (e as Error)?.message ?? "network error");
      }
      if (attempt >= retries) throw lastErr;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr ?? new HttpError("network", "unknown error");
}
