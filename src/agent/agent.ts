import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseBrief, type BriefOptions } from "../core/brief";
import { reviseDeterministic } from "../core/critic";
import { runGuardrails, type GuardrailReport, type Issue } from "../core/guardrails";
import { validateSchema, type Storyboard } from "../core/schema";
import { Tracer, type Trace, type TraceStep } from "../core/trace";
import { planDeterministic } from "../providers/deterministic";
import { defaultPlanner } from "../providers";
import type { Planner } from "../providers/types";
import type { QAReport } from "../qa/qa";
import { buildReport, renderTraceHtml, type RunReport } from "./report";

/** Where runs are stored: $STORYBOARD_RUNS_DIR, or runs/ at the repo root (independent of the cwd, for MCP clients). */
export const RUNS_DIR = resolve(process.env.STORYBOARD_RUNS_DIR ?? join(dirname(fileURLToPath(import.meta.url)), "../../runs"));

export interface AgentOptions extends BriefOptions {
  planner?: Planner;
  /** Max render + QA rounds (the first render counts). */
  maxRenders?: number;
  /** Max guardrail-driven revisions before each render. */
  maxPlanRevisions?: number;
  render?: boolean;
  scale?: number;
  crf?: number;
  runId?: string;
  runsDir?: string;
  onStep?: (step: TraceStep) => void;
  onProgress?: (stage: string, progress: number) => void;
  /** Called with every new version of the shot list (draft, then each revision). */
  onStoryboard?: (storyboard: Storyboard, version: number) => void;
  signal?: AbortSignal;
}

export interface AgentResult {
  runId: string;
  dir: string;
  storyboard: Storyboard;
  guardrails: GuardrailReport;
  qa?: QAReport;
  videoPath?: string;
  report: RunReport;
  trace: Trace;
}

export function newRunId(): string {
  const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `${ts}-${Math.random().toString(36).slice(2, 7)}`;
}

const issueLine = (i: Issue) => `${i.code}${i.sceneId ? ` [${i.sceneId}]` : ""}`;

/**
 * The agent loop:
 *   parse brief -> plan -> schema check -> (guardrails -> revise)* -> render -> QA
 *   -> if QA fails: revise -> guardrails -> re-render, up to `maxRenders` renders.
 * Every step is traced; artifacts land in runs/<runId>/.
 */
export async function runAgent(brief: string, opts: AgentOptions = {}): Promise<AgentResult> {
  const planner = opts.planner ?? defaultPlanner();
  const runId = opts.runId ?? newRunId();
  const dir = join(opts.runsDir ?? RUNS_DIR, runId);
  mkdirSync(dir, { recursive: true });
  const maxRenders = opts.maxRenders ?? 3;
  const maxPlanRevisions = opts.maxPlanRevisions ?? 4;
  const doRender = opts.render ?? true;
  const tracer = new Tracer({
    runId,
    brief,
    planner: { name: planner.name, model: planner.model },
    options: { format: opts.format, durationSec: opts.durationSec, style: opts.style, audio: opts.audio, render: doRender, scale: opts.scale ?? 1, maxRenders, maxPlanRevisions },
  });
  if (opts.onStep) tracer.onStep(opts.onStep);
  const saveTrace = () => {
    writeFileSync(join(dir, "trace.json"), JSON.stringify(tracer.trace, null, 2));
    writeFileSync(join(dir, "trace.html"), renderTraceHtml(tracer.trace));
  };
  tracer.onStep(saveTrace);

  let version = 0;
  const saveVersion = (sb: Storyboard) => {
    version++;
    const name = `storyboard.v${version}.json`;
    writeFileSync(join(dir, name), JSON.stringify(sb, null, 2));
    writeFileSync(join(dir, "storyboard.json"), JSON.stringify(sb, null, 2));
    tracer.trace.storyboardVersions.push(name);
    opts.onStoryboard?.(sb, version);
  };

  // 1. Brief -> structured parameters.
  const spec = await tracer.step("parse", 0, async () => {
    const s = parseBrief(brief, opts);
    return {
      status: "ok",
      summary: `${s.durationSec}s ${s.format} ${s.style}, category ${s.category}${s.brandName ? `, brand ${s.brandName}` : ""}, music ${s.audio ? "on" : "off"}`,
      data: s,
      value: s,
    };
  });

  // 2. Plan the shot list.
  const raw = await tracer.step("plan", 0, async () => {
    const out = await planner.plan(spec);
    const n = (out as Storyboard)?.scenes?.length;
    return { status: "ok", summary: `${planner.name} planner drafted ${n ?? "?"} scenes`, data: out, value: out };
  });

  // 3. Schema validation (an LLM draft can be malformed: fall back to the template planner).
  let sb = await tracer.step("schema", 0, async () => {
    const v = validateSchema(raw);
    if (v.ok) return { status: "ok", summary: "Shot list matches the schema", value: v.storyboard! };
    const fallback = planDeterministic(spec);
    return {
      status: "fail",
      summary: `Schema errors (${v.errors.length}); fell back to the deterministic planner`,
      data: { errors: v.errors.slice(0, 20) },
      value: fallback,
    };
  });
  saveVersion(sb);

  // Guardrails + revisions until the shot list passes (or the budget runs out).
  const planLoop = async (iteration: number): Promise<GuardrailReport> => {
    let report = runGuardrails(sb);
    for (let r = 0; ; r++) {
      const current = report;
      await tracer.step("guardrails", iteration, async () => ({
        status: current.passed ? "ok" : "fail",
        summary: current.passed
          ? `All ${current.checks.length} checks passed${current.issues.length ? ` (${current.issues.length} warnings)` : ""}`
          : `${current.issues.filter((i) => i.severity === "error").length} errors: ${current.issues.filter((i) => i.severity === "error").map(issueLine).join(", ")}`,
        data: current,
        value: undefined,
      }));
      if (report.passed || r >= maxPlanRevisions) return report;
      sb = await revise(iteration, report.issues);
      report = runGuardrails(sb);
    }
  };

  const revise = (iteration: number, issues: Issue[]) =>
    tracer.step("revise", iteration, async () => {
      const errors = issues.filter((i) => i.severity === "error");
      let note = "";
      let result;
      try {
        result = await planner.revise(sb, errors);
        if (!validateSchema(result.storyboard).ok) {
          result = reviseDeterministic(sb, errors);
          note = " (planner revision failed the schema, used the deterministic critic)";
        }
      } catch (err) {
        result = reviseDeterministic(sb, errors);
        note = ` (planner revision failed: ${err instanceof Error ? err.message : String(err)}; used the deterministic critic)`;
      }
      const next = validateSchema(result.storyboard).storyboard ?? result.storyboard;
      saveVersion(next);
      return {
        status: "ok",
        summary: `${result.changes.length} change(s)${note}`,
        data: { changes: result.changes, fixing: errors.map(issueLine), version: `v${version}` },
        value: next,
      };
    });

  let guardrails = await planLoop(0);
  let qa: QAReport | undefined;
  let videoPath: string | undefined;
  let renders = 0;

  if (doRender && guardrails.passed) {
    const { renderStoryboard } = await import("../render/render");
    const { qaVideo } = await import("../qa/qa");
    for (let it = 1; it <= maxRenders; it++) {
      const rendered = await tracer.step("render", it, async () => {
        const r = await renderStoryboard(sb, {
          outDir: dir,
          scale: opts.scale,
          crf: opts.crf,
          signal: opts.signal,
          onProgress: (p, stage) => opts.onProgress?.(stage, p),
        });
        writeFileSync(join(dir, "layout.json"), JSON.stringify(r.layout, null, 2));
        return {
          status: "ok",
          summary: `${r.frames} frames at ${r.width}x${r.height} in ${(r.elapsedMs / 1000).toFixed(1)}s`,
          data: { ...r, layout: `${r.layout.length} scenes measured` },
          value: r,
        };
      });
      renders++;
      videoPath = rendered.videoPath;
      qa = await tracer.step("qa", it, async () => {
        const report = await qaVideo(rendered.videoPath, sb, { scale: opts.scale ?? 1, layout: rendered.layout });
        writeFileSync(join(dir, "qa.json"), JSON.stringify(report, null, 2));
        const errs = report.issues.filter((i) => i.severity === "error");
        return {
          status: report.passed ? "ok" : "fail",
          summary: report.passed ? `All ${report.checks.length} QA checks passed` : `${errs.length} QA errors: ${errs.map(issueLine).join(", ")}`,
          data: report,
          value: report,
        };
      });
      if (qa.passed || it === maxRenders) break;
      sb = await revise(it, qa.issues);
      guardrails = await planLoop(it);
      if (!guardrails.passed) break;
    }
  }

  writeFileSync(join(dir, "guardrails.json"), JSON.stringify(guardrails, null, 2));
  const report = await tracer.step("report", renders, async () => {
    const r = await buildReport({ dir, trace: tracer.trace, storyboard: sb, guardrails, qa, videoPath, renders, rendered: doRender });
    return { status: r.passed ? "ok" : "fail", summary: r.headline, data: r, value: r };
  });
  saveTrace();
  return { runId, dir, storyboard: sb, guardrails, qa, videoPath, report, trace: tracer.trace };
}
