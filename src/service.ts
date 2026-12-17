import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { newRunId, RUNS_DIR, runAgent, type AgentOptions } from "./agent/agent";
import { CATEGORIES } from "./core/brief";
import { FORMAT_SPECS, FORMATS, type Format } from "./core/formats";
import { runGuardrails } from "./core/guardrails";
import { TYPOGRAPHY } from "./core/layout";
import type { LayoutMeasurement } from "./core/probe";
import { MOTION_STYLES, SCENE_KINDS, TRANSITIONS, VISUALS, validateSchema, type MotionStyle, type Storyboard } from "./core/schema";
import { STYLE_BPM } from "./providers/deterministic";

/**
 * Operations shared by the MCP server and the HTTP API. Everything a run
 * produces is stored under runs/<runId>/ so the steps can be driven
 * separately (plan now, render later, QA a video rendered elsewhere).
 */

export function templates() {
  return {
    formats: FORMATS.map((f) => ({ id: f, ...FORMAT_SPECS[f] })),
    styles: MOTION_STYLES.map((s) => ({
      id: s,
      displayFont: TYPOGRAPHY[s].display,
      bodyFont: TYPOGRAPHY[s].body,
      uppercase: TYPOGRAPHY[s].uppercase,
      targetBpm: STYLE_BPM[s],
    })),
    sceneKinds: SCENE_KINDS,
    visuals: VISUALS,
    transitions: TRANSITIONS,
    categories: CATEGORIES,
    example: "30s product teaser for a coffee app, playful, 9:16",
  };
}

export interface CreateInput {
  brief: string;
  format?: Format;
  durationSec?: number;
  style?: MotionStyle;
  audio?: boolean;
}

/** Plan + guardrails + revisions, no render. */
export async function createStoryboard(input: CreateInput, extra: Partial<AgentOptions> = {}) {
  const r = await runAgent(input.brief, { ...input, ...extra, render: false });
  return { runId: r.runId, storyboard: r.storyboard, guardrails: r.guardrails, report: r.report, steps: r.trace.steps.map(stepLine) };
}

export function runDir(runId: string): string {
  if (!/^[\w-]+$/.test(runId)) throw new Error("invalid run id");
  return join(RUNS_DIR, runId);
}

export function loadStoryboard(runId: string): Storyboard {
  const file = join(runDir(runId), "storyboard.json");
  if (!existsSync(file)) throw new Error(`run ${runId} has no storyboard`);
  const v = validateSchema(JSON.parse(readFileSync(file, "utf8")));
  if (!v.ok) throw new Error(`stored storyboard is invalid: ${v.errors.join("; ")}`);
  return v.storyboard!;
}

/** Stores a caller-provided storyboard as a new run (validated first). */
export function importStoryboard(input: unknown): { runId: string; storyboard: Storyboard } {
  const v = validateSchema(input);
  if (!v.ok) throw new Error(`invalid storyboard: ${v.errors.join("; ")}`);
  const runId = newRunId();
  mkdirSync(runDir(runId), { recursive: true });
  writeFileSync(join(runDir(runId), "storyboard.json"), JSON.stringify(v.storyboard, null, 2));
  return { runId, storyboard: v.storyboard! };
}

export async function renderRun(runId: string, opts: { scale?: number; onProgress?: (p: number, stage: string) => void } = {}) {
  const sb = loadStoryboard(runId);
  const g = runGuardrails(sb);
  if (!g.passed) {
    throw new Error(`storyboard fails guardrails: ${g.issues.filter((i) => i.severity === "error").map((i) => i.message).join(" ")}`);
  }
  const { renderStoryboard } = await import("./render/render");
  const scale = opts.scale ?? 0.5;
  const r = await renderStoryboard(sb, { outDir: runDir(runId), scale, onProgress: opts.onProgress });
  writeFileSync(join(runDir(runId), "layout.json"), JSON.stringify(r.layout, null, 2));
  writeFileSync(join(runDir(runId), "render.json"), JSON.stringify({ scale, width: r.width, height: r.height, frames: r.frames, elapsedMs: r.elapsedMs }, null, 2));
  return { runId, videoPath: r.videoPath, width: r.width, height: r.height, frames: r.frames, elapsedMs: r.elapsedMs, scenesMeasured: r.layout.length };
}

export async function qaRun(input: { runId?: string; videoPath?: string; storyboard?: unknown; scale?: number }) {
  const { qaVideo } = await import("./qa/qa");
  let sb: Storyboard;
  let video = input.videoPath;
  let layout: LayoutMeasurement[] | undefined;
  let scale = input.scale;
  if (input.runId) {
    const dir = runDir(input.runId);
    sb = loadStoryboard(input.runId);
    video ??= join(dir, "video.mp4");
    if (existsSync(join(dir, "layout.json"))) layout = JSON.parse(readFileSync(join(dir, "layout.json"), "utf8"));
    if (scale === undefined && existsSync(join(dir, "render.json"))) scale = JSON.parse(readFileSync(join(dir, "render.json"), "utf8")).scale;
  } else {
    const v = validateSchema(input.storyboard);
    if (!v.ok) throw new Error(`a runId or a valid storyboard is required: ${v.errors.join("; ")}`);
    sb = v.storyboard!;
  }
  if (!video) throw new Error("videoPath is required without a runId");
  const report = await qaVideo(video, sb, { scale: scale ?? 1, layout });
  if (input.runId) writeFileSync(join(runDir(input.runId), "qa.json"), JSON.stringify(report, null, 2));
  return report;
}

export function listRuns(limit = 30) {
  if (!existsSync(RUNS_DIR)) return [];
  return readdirSync(RUNS_DIR)
    .filter((d) => existsSync(join(RUNS_DIR, d, "storyboard.json")))
    .sort()
    .reverse()
    .slice(0, limit)
    .map((runId) => {
      const dir = join(RUNS_DIR, runId);
      const report = existsSync(join(dir, "report.json")) ? JSON.parse(readFileSync(join(dir, "report.json"), "utf8")) : undefined;
      return { runId, hasVideo: existsSync(join(dir, "video.mp4")), headline: report?.headline as string | undefined };
    });
}

function stepLine(s: { kind: string; iteration: number; status: string; summary: string }) {
  return `${s.kind}#${s.iteration} ${s.status}: ${s.summary}`;
}
