#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runAgent } from "./agent/agent";
import { FORMATS, type Format } from "./core/formats";
import { MOTION_STYLES, validateSchema, type MotionStyle } from "./core/schema";
import { defaultPlanner, type PlannerName } from "./providers";

const HELP = `storyboard-agent: brief in, rendered and QA-checked video out.

Usage:
  npm run agent -- "<brief>" [options]
  npm run agent -- qa <video.mp4> <storyboard.json> [--scale 0.5]

Options:
  --format 9:16|16:9|1:1     override the format read from the brief
  --duration <seconds>       override the duration
  --style playful|minimal|bold|tech
  --no-audio                 no music track
  --no-render                plan and check only
  --scale <0.25..1>          render scale (1 = full resolution)
  --planner auto|deterministic|anthropic
  --max-renders <n>          render + QA rounds (default 3)
`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      format: { type: "string" },
      duration: { type: "string" },
      style: { type: "string" },
      "no-audio": { type: "boolean" },
      "no-render": { type: "boolean" },
      scale: { type: "string" },
      planner: { type: "string" },
      "max-renders": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help || positionals.length === 0) {
    console.log(HELP);
    return;
  }
  if (positionals[0] === "qa") {
    const [, video, sbPath] = positionals;
    if (!video || !sbPath) throw new Error("usage: qa <video.mp4> <storyboard.json>");
    const v = validateSchema(JSON.parse(readFileSync(sbPath, "utf8")));
    if (!v.ok) throw new Error(`invalid storyboard: ${v.errors.join("; ")}`);
    const { qaVideo } = await import("./qa/qa");
    const report = await qaVideo(video, v.storyboard!, { scale: values.scale ? Number(values.scale) : 1 });
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.passed ? 0 : 1;
    return;
  }
  const format = values.format as Format | undefined;
  if (format && !FORMATS.includes(format)) throw new Error(`--format must be one of ${FORMATS.join(", ")}`);
  const style = values.style as MotionStyle | undefined;
  if (style && !MOTION_STYLES.includes(style)) throw new Error(`--style must be one of ${MOTION_STYLES.join(", ")}`);

  let lastPct = -1;
  const result = await runAgent(positionals.join(" "), {
    format,
    style,
    durationSec: values.duration ? Number(values.duration) : undefined,
    audio: values["no-audio"] ? false : undefined,
    render: !values["no-render"],
    scale: values.scale ? Number(values.scale) : undefined,
    maxRenders: values["max-renders"] ? Number(values["max-renders"]) : undefined,
    planner: values.planner ? defaultPlanner(values.planner as PlannerName) : undefined,
    onStep: (s) => console.log(`[${s.kind}#${s.iteration}] ${s.status.padEnd(5)} ${s.summary} (${s.durationMs} ms)`),
    onProgress: (stage, p) => {
      const pct = Math.floor(p * 10) * 10;
      if (stage === "render" && pct !== lastPct) {
        lastPct = pct;
        process.stdout.write(`  render ${pct}%\r`);
      }
    },
  });
  console.log(`\n${result.report.headline}`);
  console.log(`run:    ${result.dir}`);
  if (result.videoPath) console.log(`video:  ${result.videoPath}`);
  console.log(`trace:  ${result.dir}/trace.html`);
  process.exitCode = result.report.passed ? 0 : 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
