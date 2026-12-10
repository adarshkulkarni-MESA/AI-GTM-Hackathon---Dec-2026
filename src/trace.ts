import { randomUUID } from "node:crypto";
import { config } from "./config.js";
import type { LlmStats, RunSnapshot, SourceHealth, StepName, StepState, TraceEvent } from "./types.js";

const STEP_LABELS: Record<StepName, string> = {
  understand: "Understand",
  search: "Search",
  rights: "Rights check",
  verify: "Verify",
  final: "Final",
};

/** The `run` object: built first, written to by every pipeline step. */
export class Run {
  readonly run_id: string;
  readonly startedAt = Date.now();
  endedAt: number | null = null;
  status: "running" | "done" | "error" = "running";
  error: string | null = null;
  steps: StepState[];
  sources: SourceHealth[] = [];
  trace: TraceEvent[] = [];
  llm: LlmStats = {
    provider: null,
    model: null,
    calls: 0,
    input_tokens: 0,
    output_tokens: 0,
    cost_inr_est: 0,
  };

  constructor(run_id?: string) {
    this.run_id = run_id && /^[\w-]{6,64}$/.test(run_id) ? run_id : randomUUID();
    this.steps = (Object.keys(STEP_LABELS) as StepName[]).map((name) => ({
      name,
      label: STEP_LABELS[name],
      status: "pending",
      ms: null,
      note: null,
    }));
  }

  event(step: StepName, msg: string, data?: Record<string, unknown>): TraceEvent {
    const ev: TraceEvent = { t: Date.now() - this.startedAt, step, msg, ...(data ? { data } : {}) };
    this.trace.push(ev);
    return ev;
  }

  private stepState(name: StepName): StepState {
    const s = this.steps.find((x) => x.name === name);
    if (!s) throw new Error(`unknown step ${name}`);
    return s;
  }

  /** Time a step; status and milliseconds are what the live stepper shows. */
  async step<T>(name: StepName, fn: () => Promise<T>): Promise<T> {
    const s = this.stepState(name);
    s.status = "running";
    const t0 = Date.now();
    this.event(name, `${s.label} started`);
    try {
      const out = await fn();
      s.status = "done";
      s.ms = Date.now() - t0;
      this.event(name, `${s.label} finished`, { ms: s.ms });
      return out;
    } catch (e) {
      s.status = "error";
      s.ms = Date.now() - t0;
      s.note = e instanceof Error ? e.message : String(e);
      this.event(name, `${s.label} failed: ${s.note}`);
      throw e;
    }
  }

  skipStep(name: StepName, note: string): void {
    const s = this.stepState(name);
    s.status = "skipped";
    s.note = note;
    this.event(name, `${s.label} skipped: ${note}`);
  }

  addSource(h: SourceHealth): void {
    this.sources.push(h);
    const bits = [h.status, `${h.count} results`, `${h.ms} ms`, h.note].filter(Boolean);
    this.event("search", `source ${h.name}: ${bits.join(" · ")}`);
  }

  addLlmUsage(provider: string, model: string, inTok: number, outTok: number): void {
    this.llm.provider = provider;
    this.llm.model = model;
    this.llm.calls += 1;
    this.llm.input_tokens += inTok;
    this.llm.output_tokens += outTok;
    const usd = (this.llm.input_tokens * config.priceInPerM + this.llm.output_tokens * config.priceOutPerM) / 1e6;
    this.llm.cost_inr_est = Math.round(usd * config.usdInr * 100) / 100;
  }

  finish(error?: string): void {
    this.endedAt = Date.now();
    if (error) {
      this.status = "error";
      this.error = error;
    } else this.status = "done";
  }

  snapshot(): RunSnapshot {
    return {
      run_id: this.run_id,
      status: this.status,
      started_at: new Date(this.startedAt).toISOString(),
      ended_at: this.endedAt ? new Date(this.endedAt).toISOString() : null,
      total_ms: this.endedAt ? this.endedAt - this.startedAt : null,
      steps: this.steps,
      sources: this.sources,
      llm: this.llm,
      trace: this.trace,
      error: this.error,
    };
  }
}
