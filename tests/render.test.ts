import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent/agent";
import { planDeterministic } from "../src/providers/deterministic";
import type { Planner } from "../src/providers/types";
import { reviseDeterministic } from "../src/core/critic";
import { renderStoryboard } from "../src/render/render";
import { plannedStoryboard, renderTestsEnabled, tempDir } from "./helpers";

/**
 * Real renders (Chrome + ffmpeg). These prove the in-browser layout probe
 * sees overflow that the pre-render estimate misses, and that the agent
 * fixes it by revising and re-rendering.
 */
describe.runIf(renderTestsEnabled)("rendering", () => {
  // Wide glyphs: the average-width estimate says this fits, the real font does not.
  const WIDE = "MWMWMWMWMW";

  it("measures every scene during the render", async () => {
    const sb = plannedStoryboard("6s teaser for a coffee app, playful, 1:1");
    const r = await renderStoryboard(sb, { outDir: tempDir(), scale: 0.25 });
    expect(r.layout.map((m) => m.sceneId).sort()).toEqual(sb.scenes.map((s) => s.id).sort());
    expect(r.layout.every((m) => m.fontsReady && !m.overflow)).toBe(true);
  }, 180_000);

  it("re-renders after a measured overflow and passes QA on the second render", async () => {
    const wide: Planner = {
      name: "wide-glyphs",
      plan: async (brief) => {
        const sb = planDeterministic(brief);
        sb.scenes[0]!.headline = WIDE;
        return sb;
      },
      revise: async (sb, issues) => reviseDeterministic(sb, issues),
    };
    const r = await runAgent("6s teaser for a coffee app, playful, 1:1", { planner: wide, scale: 0.25, runsDir: tempDir() });
    const kinds = r.trace.steps.map((s) => `${s.kind}:${s.status}`);
    expect(kinds).toContain("qa:fail");
    expect(r.trace.steps.find((s) => s.kind === "qa")!.summary).toMatch(/TEXT_OVERFLOW/);
    expect(r.report.renders).toBe(2);
    expect(r.report.passed).toBe(true);
  }, 300_000);
});
