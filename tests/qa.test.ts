import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { LayoutMeasurement } from "../src/core/probe";
import { qaVideo } from "../src/qa/qa";
import { hasFfmpeg, plannedStoryboard, tempDir } from "./helpers";

/**
 * QA against synthetic videos made with ffmpeg (no Remotion needed):
 * a flat-color clip must fail the blank check, a short clip the duration
 * check, and a fake overflow measurement the layout check.
 */
describe.runIf(hasFfmpeg())("QA on synthetic videos", () => {
  const dir = tempDir();
  const sb = plannedStoryboard("8s teaser for a coffee app, playful, 1:1, no music");
  const blank = join(dir, "blank.mp4");
  const busy = join(dir, "busy.mp4");
  const short = join(dir, "short.mp4");

  beforeAll(() => {
    const ff = (args: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args]);
    ff(["-f", "lavfi", "-i", "color=c=0xf4efe6:s=540x540:r=30:d=8", "-c:v", "libx264", "-pix_fmt", "yuv420p", blank]);
    ff(["-f", "lavfi", "-i", "testsrc2=s=540x540:r=30:d=8", "-c:v", "libx264", "-pix_fmt", "yuv420p", busy]);
    ff(["-f", "lavfi", "-i", "testsrc2=s=540x540:r=30:d=5", "-c:v", "libx264", "-pix_fmt", "yuv420p", short]);
  });

  it("passes a busy video of the right size and length", async () => {
    const r = await qaVideo(busy, sb, { scale: 0.5 });
    expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(r.metrics).toMatchObject({ width: 540, height: 540, codec: "h264" });
  });

  it("flags blank frames", async () => {
    const r = await qaVideo(blank, sb, { scale: 0.5 });
    expect(r.passed).toBe(false);
    expect(r.issues.filter((i) => i.code === "BLANK_FRAME").length).toBeGreaterThan(10);
  });

  it("flags duration drift and wrong resolution", async () => {
    const r = await qaVideo(short, sb, { scale: 1 });
    const codes = r.issues.map((i) => i.code);
    expect(codes).toContain("DURATION_DRIFT");
    expect(codes).toContain("WRONG_RESOLUTION");
  });

  it("turns measured overflow and missing measurements into issues", async () => {
    const layout: LayoutMeasurement[] = [
      { sceneId: sb.scenes[0]!.id, frame: 40, box: { width: 900, height: 500 }, content: { x: -30, y: 0, width: 960, height: 300 }, ratio: 1.07, overflow: true, fontsReady: true },
    ];
    const r = await qaVideo(busy, sb, { scale: 0.5, layout });
    expect(r.issues.find((i) => i.code === "TEXT_OVERFLOW")?.sceneId).toBe(sb.scenes[0]!.id);
    expect(r.issues.filter((i) => i.code === "LAYOUT_NOT_MEASURED")).toHaveLength(sb.scenes.length - 1);
  });

  it("requires an audio track when music was planned", async () => {
    const r = await qaVideo(busy, { ...sb, audio: { ...sb.audio, enabled: true } }, { scale: 0.5 });
    expect(r.issues.map((i) => i.code)).toContain("AUDIO_MISSING");
  });

  it("reports a missing file", async () => {
    const r = await qaVideo(join(dir, "nope.mp4"), sb);
    expect(r.issues[0]!.code).toBe("VIDEO_MISSING");
  });
});
