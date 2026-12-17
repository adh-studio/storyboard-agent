/** Structured trace of one agent run: every step, its timing, inputs and outputs. */

export type StepKind = "parse" | "plan" | "schema" | "guardrails" | "revise" | "render" | "qa" | "report";

export interface TraceStep {
  index: number;
  kind: StepKind;
  /** Render iteration this step belongs to (0 = before the first render). */
  iteration: number;
  startedAt: string;
  durationMs: number;
  status: "ok" | "fail" | "error" | "skipped";
  summary: string;
  data?: unknown;
}

export interface Trace {
  runId: string;
  createdAt: string;
  brief: string;
  planner: { name: string; model?: string };
  options: Record<string, unknown>;
  steps: TraceStep[];
  storyboardVersions: string[];
}

export class Tracer {
  readonly trace: Trace;
  private listeners: ((step: TraceStep) => void)[] = [];

  constructor(init: Omit<Trace, "steps" | "createdAt" | "storyboardVersions">) {
    this.trace = { ...init, createdAt: new Date().toISOString(), steps: [], storyboardVersions: [] };
  }

  onStep(fn: (step: TraceStep) => void): void {
    this.listeners.push(fn);
  }

  /** Runs `fn` as a traced step. `fn` returns the status, a summary and optional data. */
  async step<T>(
    kind: StepKind,
    iteration: number,
    fn: () => Promise<{ status: TraceStep["status"]; summary: string; data?: unknown; value: T }>,
  ): Promise<T> {
    const started = Date.now();
    const startedAt = new Date(started).toISOString();
    try {
      const r = await fn();
      this.push({ index: this.trace.steps.length, kind, iteration, startedAt, durationMs: Date.now() - started, status: r.status, summary: r.summary, data: r.data });
      return r.value;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.push({ index: this.trace.steps.length, kind, iteration, startedAt, durationMs: Date.now() - started, status: "error", summary: message.slice(0, 500) });
      throw err;
    }
  }

  private push(step: TraceStep) {
    this.trace.steps.push(step);
    for (const l of this.listeners) l(step);
  }
}
