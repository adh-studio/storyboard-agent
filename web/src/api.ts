import type { Format } from "../../src/core/formats";
import type { GuardrailReport } from "../../src/core/guardrails";
import type { MotionStyle, Storyboard } from "../../src/core/schema";
import type { Trace, TraceStep } from "../../src/core/trace";
import type { RunReport } from "../../src/agent/report";
import type { QAReport } from "../../src/qa/qa";

export type { GuardrailReport, QAReport, RunReport, Storyboard, Trace, TraceStep };

export interface RunRequest {
  brief: string;
  format?: Format;
  durationSec?: number;
  style?: MotionStyle;
  audio?: boolean;
  scale?: number;
}

export interface RunData {
  runId: string;
  storyboard?: Storyboard;
  trace?: Trace;
  report?: RunReport;
  guardrails?: GuardrailReport;
  qa?: QAReport;
  video?: string;
  running?: boolean;
}

export type RunEvent =
  | { type: "queued" }
  | { type: "step"; step: TraceStep }
  | { type: "storyboard"; storyboard: Storyboard; version: number }
  | { type: "progress"; stage: string; progress: number }
  | { type: "done"; report: RunReport; video: string | null }
  | { type: "error"; message: string }
  | { type: "end" };

async function json<T>(res: Response): Promise<T> {
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body as T;
}

export const api = {
  health: () => fetch("/api/health").then((r) => json<{ planner: string; model: string | null }>(r)),
  plan: (req: RunRequest) =>
    fetch("/api/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req) }).then((r) => json<RunData>(r)),
  start: (req: RunRequest) =>
    fetch("/api/runs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req) }).then((r) => json<{ runId: string }>(r)),
  run: (runId: string) => fetch(`/api/runs/${runId}`).then((r) => json<RunData>(r)),
  runs: () => fetch("/api/runs").then((r) => json<{ runId: string; hasVideo: boolean; headline?: string }[]>(r)),
  events: (runId: string, onEvent: (e: RunEvent) => void): (() => void) => {
    const es = new EventSource(`/api/runs/${runId}/events`);
    es.onmessage = (m) => {
      const e = JSON.parse(m.data) as RunEvent;
      onEvent(e);
      if (e.type === "end") es.close();
    };
    es.onerror = () => {
      es.close();
      onEvent({ type: "end" });
    };
    return () => es.close();
  },
};
