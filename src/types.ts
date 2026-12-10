// Shared types. Kept deliberately flat so the JSON contract (magicroll_assets.json) is easy to read.

export type Kind = "image" | "video" | "social_link";
export type Track = "incident" | "context";
export type StepName = "understand" | "search" | "rights" | "verify" | "final";
export type StepStatus = "pending" | "running" | "done" | "skipped" | "error";
export type SourceStatus = "ok" | "skipped" | "timeout" | "rate_limited" | "error";

export interface TraceEvent {
  t: number; // ms since run start
  step: StepName;
  msg: string;
  data?: Record<string, unknown>;
}

export interface QuerySpec {
  q: string;
  lang: string; // ISO-ish code, e.g. "en", "hi", "kn"
  line_id: number | null; // script line this query is meant to illustrate
}

export interface ScriptLine {
  id: number;
  original: string;
  english: string;
}

export interface Understanding {
  language: string; // human-readable, e.g. "Hindi"
  language_code: string;
  summary_en: string;
  what: string | null;
  where: string | null;
  when: string | null; // as stated in the script; never invented
  people: string[];
  orgs: string[];
  objects: string[];
  lines: ScriptLine[];
  incident_queries: QuerySpec[];
  context_queries: QuerySpec[];
  official_bodies: string[];
}

export interface Candidate {
  id: string;
  kind: Kind;
  track: Track;
  preview_url: string | null; // hot-linked for preview only, never re-hosted
  media_url: string | null;
  source_url: string;
  platform: string;
  owner: string | null; // null = unknown; never invented
  posted_at: string | null; // ISO; null = unknown; never invented
  posted_at_basis: "upload" | "published" | "created" | null;
  licence_raw: string | null; // exactly as the source reported it
  licence_url: string | null;
  title: string;
  description: string | null;
  width: number | null;
  height: number | null;
  found_via: { source: string; query: string; line_id: number | null };
  script_line_id: number | null;
  trace: TraceEvent[]; // per-visual decision trace ("Why?")
}

export interface SourceHealth {
  name: string;
  track: Track;
  status: SourceStatus;
  count: number;
  ms: number;
  note: string | null;
  cached?: boolean;
}

export interface StepState {
  name: StepName;
  label: string;
  status: StepStatus;
  ms: number | null;
  note: string | null;
}

export interface LlmStats {
  provider: string | null;
  model: string | null;
  calls: number;
  input_tokens: number;
  output_tokens: number;
  cost_inr_est: number;
}

export interface RunSnapshot {
  run_id: string;
  status: "running" | "done" | "error";
  started_at: string;
  ended_at: string | null;
  total_ms: number | null;
  steps: StepState[];
  sources: SourceHealth[];
  llm: LlmStats;
  trace: TraceEvent[];
  error: string | null;
}
