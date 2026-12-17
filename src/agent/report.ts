import { existsSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { GuardrailReport } from "../core/guardrails";
import type { Storyboard } from "../core/schema";
import type { Trace } from "../core/trace";
import type { QAReport } from "../qa/qa";

export interface RunReport {
  runId: string;
  passed: boolean;
  headline: string;
  planner: string;
  renders: number;
  revisions: number;
  guardrailsFirstPass: boolean;
  guardrailsPassed: boolean;
  qaPassed?: boolean;
  qaFirstPass?: boolean;
  remainingIssues: string[];
  video?: { file: string; sizeBytes: number; durationSec?: number; width?: number; height?: number };
  contactSheet?: string;
  totalMs: number;
  scenes: { id: string; kind: string; durationSec: number; headline: string }[];
}

export async function buildReport(args: {
  dir: string;
  trace: Trace;
  storyboard: Storyboard;
  guardrails: GuardrailReport;
  qa?: QAReport;
  videoPath?: string;
  renders: number;
  rendered: boolean;
}): Promise<RunReport> {
  const { dir, trace, storyboard: sb, guardrails, qa, videoPath, renders } = args;
  const steps = trace.steps;
  const firstGuard = steps.find((s) => s.kind === "guardrails");
  const qaSteps = steps.filter((s) => s.kind === "qa");
  let contactSheetFile: string | undefined;
  if (videoPath && existsSync(videoPath)) {
    try {
      const { contactSheet } = await import("../qa/qa");
      contactSheetFile = basename(await contactSheet(videoPath, join(dir, "sheet.png"), { count: Math.min(8, sb.scenes.length + 2), width: sb.format === "16:9" ? 320 : 200 }));
    } catch {
      contactSheetFile = undefined;
    }
  }
  const passed = guardrails.passed && (args.rendered ? qa?.passed === true : true);
  const remaining = [...guardrails.issues, ...(qa?.issues ?? [])]
    .filter((i) => i.severity === "error")
    .map((i) => `${i.code}${i.sceneId ? ` [${i.sceneId}]` : ""}: ${i.message}`);
  const headline = passed
    ? args.rendered
      ? `Rendered and passed QA after ${renders} render(s)`
      : "Shot list passed all guardrails (render skipped)"
    : `Stopped with ${remaining.length} open issue(s)`;
  const report: RunReport = {
    runId: trace.runId,
    passed,
    headline,
    planner: trace.planner.model ? `${trace.planner.name} (${trace.planner.model})` : trace.planner.name,
    renders,
    revisions: steps.filter((s) => s.kind === "revise").length,
    guardrailsFirstPass: firstGuard?.status === "ok",
    guardrailsPassed: guardrails.passed,
    qaPassed: qa?.passed,
    qaFirstPass: qaSteps.length ? qaSteps[0]!.status === "ok" : undefined,
    remainingIssues: remaining,
    video:
      videoPath && existsSync(videoPath)
        ? { file: basename(videoPath), sizeBytes: statSync(videoPath).size, durationSec: qa?.metrics.durationSec, width: qa?.metrics.width, height: qa?.metrics.height }
        : undefined,
    contactSheet: contactSheetFile,
    totalMs: steps.reduce((a, s) => a + s.durationMs, 0),
    scenes: sb.scenes.map((s) => ({ id: s.id, kind: s.kind, durationSec: Math.round(s.durationSec * 100) / 100, headline: s.headline })),
  };
  writeFileSync(join(dir, "report.json"), JSON.stringify(report, null, 2));
  writeFileSync(join(dir, "report.md"), reportMarkdown(report, sb, guardrails, qa));
  return report;
}

function reportMarkdown(r: RunReport, sb: Storyboard, g: GuardrailReport, qa?: QAReport): string {
  const lines = [
    `# ${sb.title}`,
    "",
    `**${r.headline}.** Planner: ${r.planner}. Revisions: ${r.revisions}. Renders: ${r.renders}.`,
    "",
    "## Shot list",
    "",
    "| # | Kind | Duration | Headline | Visual | Transition out |",
    "| --- | --- | --- | --- | --- | --- |",
    ...sb.scenes.map((s, i) => `| ${i + 1} | ${s.kind} | ${s.durationSec.toFixed(2)}s | ${s.headline.replace(/\|/g, "/")} | ${s.visual} | ${i === sb.scenes.length - 1 ? "end" : `${s.transitionOut.type} ${s.transitionOut.durationSec}s`} |`),
    "",
    "## Guardrails",
    "",
    ...g.checks.map((c) => `- ${c.passed ? "PASS" : "FAIL"} ${c.name}`),
    "",
  ];
  if (qa) {
    lines.push("## QA", "", ...qa.checks.map((c) => `- ${c.passed ? "PASS" : "FAIL"} ${c.name}: ${c.detail}`), "");
  }
  if (r.remainingIssues.length) lines.push("## Open issues", "", ...r.remainingIssues.map((i) => `- ${i}`), "");
  return lines.join("\n");
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A self-contained HTML page for one trace (opened straight from runs/<id>/trace.html). */
export function renderTraceHtml(trace: Trace): string {
  const color: Record<string, string> = { ok: "#2f7d5b", fail: "#b5542b", error: "#b3261e", skipped: "#777" };
  const rows = trace.steps
    .map(
      (s) => `<li class="step">
  <div class="dot" style="background:${color[s.status]}"></div>
  <div class="body">
    <div class="head"><span class="kind">${esc(s.kind)}</span><span class="iter">iteration ${s.iteration}</span><span class="status" style="color:${color[s.status]}">${s.status}</span><span class="ms">${s.durationMs} ms</span></div>
    <div class="summary">${esc(s.summary)}</div>
    ${s.data !== undefined ? `<details><summary>data</summary><pre>${esc(JSON.stringify(s.data, null, 2).slice(0, 60000))}</pre></details>` : ""}
  </div>
</li>`,
    )
    .join("\n");
  const hasVideo = trace.steps.some((s) => s.kind === "render" && s.status === "ok");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Trace ${esc(trace.runId)}</title>
<style>
  :root { color-scheme: light; --ink:#1d1c1a; --muted:#6b675f; --line:#e4e0d8; --bg:#f7f5f1; --card:#fff; }
  * { box-sizing: border-box; }
  body { margin:0; font: 15px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; color:var(--ink); background:var(--bg); }
  main { max-width: 960px; margin: 0 auto; padding: 40px 20px 80px; }
  h1 { font-size: 22px; margin: 0 0 4px; letter-spacing: -0.01em; }
  .meta { color: var(--muted); margin-bottom: 28px; }
  .media { display:flex; gap:20px; flex-wrap:wrap; margin-bottom: 28px; }
  video { max-height: 420px; max-width: 100%; border-radius: 12px; background:#000; }
  ol { list-style:none; padding:0; margin:0; border-left: 2px solid var(--line); }
  .step { position:relative; padding: 0 0 18px 22px; }
  .dot { position:absolute; left:-7px; top:6px; width:12px; height:12px; border-radius:50%; }
  .body { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:12px 14px; }
  .head { display:flex; gap:12px; align-items:baseline; flex-wrap:wrap; }
  .kind { font-weight:600; text-transform:uppercase; letter-spacing:.06em; font-size:12px; }
  .iter, .ms { color:var(--muted); font-size:12px; }
  .status { font-size:12px; font-weight:600; }
  .summary { margin-top:4px; }
  details { margin-top:8px; } summary { cursor:pointer; color:var(--muted); font-size:13px; }
  pre { overflow:auto; max-height: 360px; font-size:12px; background:#faf9f6; padding:10px; border-radius:8px; border:1px solid var(--line); }
</style></head>
<body><main>
<h1>Run ${esc(trace.runId)}</h1>
<div class="meta">${esc(trace.brief)}<br>Planner: ${esc(trace.planner.name)}${trace.planner.model ? ` (${esc(trace.planner.model)})` : ""} &middot; ${trace.steps.length} steps &middot; started ${esc(trace.createdAt)}</div>
${hasVideo ? `<div class="media"><video src="video.mp4" controls playsinline></video></div>` : ""}
<ol>
${rows}
</ol>
</main></body></html>
`;
}
