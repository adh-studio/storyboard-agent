/**
 * npm run eval            plan + guardrails + render + QA for every case
 * npm run eval -- --no-render   planner and guardrails only (what CI runs)
 * npm run eval -- --only coffee-teaser --scale 0.5
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parseArgs } from "node:util";
import { runAgent } from "../src/agent/agent";
import { validateSchema } from "../src/core/schema";
import { DeterministicPlanner, defaultPlanner } from "../src/providers";
import { CASES, type EvalCase } from "./briefs";

const { values } = parseArgs({
  options: {
    "no-render": { type: "boolean" },
    only: { type: "string" },
    scale: { type: "string" },
    planner: { type: "string" },
  },
});
const render = !values["no-render"];
const scale = values.scale ? Number(values.scale) : 0.5;
const planner = values.planner === "anthropic" ? defaultPlanner("anthropic") : new DeterministicPlanner();
const cases = values.only ? CASES.filter((c) => c.id === values.only) : CASES;
const outDir = join(process.cwd(), "evals/results");
const runsDir = join(process.cwd(), "runs/eval");
mkdirSync(outDir, { recursive: true });

interface Row {
  id: string;
  schemaValid: boolean;
  expectationsMet: boolean;
  expectationMisses: string[];
  guardrailsFirstPass: boolean;
  guardrailsPassed: boolean;
  revisions: number;
  rendered?: boolean;
  renders?: number;
  qaPassedWithin2?: boolean;
  qaFirstPass?: boolean;
  sizeMB?: number;
  seconds: number;
  runId: string;
}

function checkExpectations(c: EvalCase, sb: import("../src/core/schema").Storyboard): string[] {
  const miss: string[] = [];
  const e = c.expect;
  if (sb.format !== e.format) miss.push(`format ${sb.format} != ${e.format}`);
  if (sb.durationSec !== e.durationSec) miss.push(`duration ${sb.durationSec} != ${e.durationSec}`);
  if (sb.style !== e.style) miss.push(`style ${sb.style} != ${e.style}`);
  if (sb.audio.enabled !== e.audio) miss.push(`audio ${sb.audio.enabled} != ${e.audio}`);
  if (e.brand && sb.brand.name !== e.brand) miss.push(`brand ${sb.brand.name} != ${e.brand}`);
  const n = sb.scenes.length;
  if (n < e.scenes[0] || n > e.scenes[1]) miss.push(`${n} scenes, expected ${e.scenes[0]}-${e.scenes[1]}`);
  if (sb.scenes[0]?.kind !== "hook") miss.push("does not open with a hook");
  if (sb.scenes.at(-1)?.kind !== "cta") miss.push("does not end with a CTA");
  if (!sb.scenes.at(-1)?.headline.toLowerCase().includes(sb.brand.name.toLowerCase())) miss.push("CTA does not name the brand");
  return miss;
}

const rows: Row[] = [];
for (const c of cases) {
  const started = Date.now();
  process.stdout.write(`${c.id.padEnd(20)} `);
  const r = await runAgent(c.brief, { planner, render, scale, maxRenders: 3, runsDir });
  const misses = checkExpectations(c, r.storyboard);
  const row: Row = {
    id: c.id,
    schemaValid: validateSchema(r.storyboard).ok && r.trace.steps.find((s) => s.kind === "schema")?.status === "ok",
    expectationsMet: misses.length === 0,
    expectationMisses: misses,
    guardrailsFirstPass: r.report.guardrailsFirstPass,
    guardrailsPassed: r.report.guardrailsPassed,
    revisions: r.report.revisions,
    seconds: Math.round((Date.now() - started) / 100) / 10,
    runId: r.runId,
  };
  if (render) {
    row.rendered = Boolean(r.videoPath);
    row.renders = r.report.renders;
    row.qaFirstPass = r.report.qaFirstPass;
    row.qaPassedWithin2 = r.report.qaPassed === true && r.report.renders <= 2;
    row.sizeMB = r.report.video ? Math.round((r.report.video.sizeBytes / 1e6) * 100) / 100 : undefined;
  }
  rows.push(row);
  console.log(
    [
      row.schemaValid ? "schema ok" : "SCHEMA FAIL",
      row.expectationsMet ? "expect ok" : `EXPECT: ${misses.join("; ")}`,
      `guardrails ${row.guardrailsFirstPass ? "1st try" : row.guardrailsPassed ? `after ${row.revisions} rev` : "FAIL"}`,
      render ? `qa ${row.qaPassedWithin2 ? `pass (${row.renders} render${row.renders === 1 ? "" : "s"})` : "FAIL"}` : "",
      `${row.seconds}s`,
    ]
      .filter(Boolean)
      .join(" | "),
  );
}

const pct = (n: number) => `${Math.round((n / rows.length) * 100)}%`;
const count = (f: (r: Row) => boolean | undefined) => rows.filter((r) => f(r)).length;
const scores = {
  cases: rows.length,
  planner: planner.name,
  schemaValid: count((r) => r.schemaValid),
  expectationsMet: count((r) => r.expectationsMet),
  guardrailsFirstPass: count((r) => r.guardrailsFirstPass),
  guardrailsPassed: count((r) => r.guardrailsPassed),
  ...(render
    ? {
        renderSuccess: count((r) => r.rendered),
        qaFirstPass: count((r) => r.qaFirstPass),
        qaPassedWithin2Renders: count((r) => r.qaPassedWithin2),
        scale,
      }
    : {}),
};

console.log("\nScores");
console.log(`  schema valid              ${scores.schemaValid}/${rows.length} (${pct(scores.schemaValid)})`);
console.log(`  expectations met          ${scores.expectationsMet}/${rows.length} (${pct(scores.expectationsMet)})`);
console.log(`  guardrails, first draft   ${scores.guardrailsFirstPass}/${rows.length} (${pct(scores.guardrailsFirstPass)})`);
console.log(`  guardrails, after revise  ${scores.guardrailsPassed}/${rows.length} (${pct(scores.guardrailsPassed)})`);
if (render) {
  console.log(`  render success            ${scores.renderSuccess}/${rows.length} (${pct(scores.renderSuccess!)})`);
  console.log(`  QA pass, first render     ${scores.qaFirstPass}/${rows.length} (${pct(scores.qaFirstPass!)})`);
  console.log(`  QA pass within 2 renders  ${scores.qaPassedWithin2Renders}/${rows.length} (${pct(scores.qaPassedWithin2Renders!)})`);
}

const file = join(outDir, render ? "latest-render.json" : "latest-plan.json");
writeFileSync(file, JSON.stringify({ date: new Date().toISOString(), scores, rows }, null, 2));
console.log(`\nwrote ${relative(process.cwd(), file)}`);

const ok =
  scores.schemaValid === rows.length &&
  scores.expectationsMet === rows.length &&
  scores.guardrailsPassed === rows.length &&
  (!render || (scores.renderSuccess === rows.length && scores.qaPassedWithin2Renders === rows.length));
process.exitCode = ok ? 0 : 1;
