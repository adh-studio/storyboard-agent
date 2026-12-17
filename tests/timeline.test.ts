import { describe, expect, it } from "vitest";
import { allocateBeats, buildTimeline, cutTimesSec, fitBpm, transitionFrames } from "../src/core/timeline";
import { plannedStoryboard } from "./helpers";

describe("timeline", () => {
  const sb = plannedStoryboard("30s product teaser for a coffee app, playful, 9:16");

  it("lasts exactly the planned duration, transitions included", () => {
    const tl = buildTimeline(sb);
    expect(tl.totalFrames).toBe(30 * 30);
    // TransitionSeries length = sum(sequences) - sum(transitions)
    const seq = tl.entries.reduce((a, e) => a + e.sequenceFrames, 0);
    const trans = tl.entries.reduce((a, e) => a + e.transitionOutFrames, 0);
    expect(seq - trans).toBe(tl.totalFrames);
  });

  it("puts each cut in the middle of its transition", () => {
    const tl = buildTimeline(sb);
    tl.entries.slice(1).forEach((e, i) => {
      const prev = tl.entries[i]!;
      expect(e.cutIn).toBe(prev.cutOut);
      expect(e.transitionInFrames).toBe(prev.transitionOutFrames);
      expect(e.fullyVisibleFrom).toBe(e.cutIn + e.transitionInFrames / 2);
    });
  });

  it("uses even transition lengths and none after the last scene", () => {
    sb.scenes.forEach((s, i) => {
      const f = transitionFrames(s, 30, i === sb.scenes.length - 1);
      expect(f % 2).toBe(0);
      if (i === sb.scenes.length - 1) expect(f).toBe(0);
    });
  });

  it("fits a tempo so the duration is a whole number of beats", () => {
    for (const [d, target] of [[15, 110], [20, 84], [30, 128], [7, 116]] as const) {
      const bpm = fitBpm(d, target);
      expect(Math.abs(bpm - target)).toBeLessThan(target * 0.08);
      const beats = (d * bpm) / 60;
      expect(Math.abs(beats - Math.round(beats))).toBeLessThan(1e-3);
    }
  });

  it("allocates beats by weight, respecting minimums and the total", () => {
    const out = allocateBeats(20, [1, 2, 1], [3, 3, 3]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(20);
    expect(Math.min(...out)).toBeGreaterThanOrEqual(3);
    expect(out[1]).toBeGreaterThan(out[0]!);
    expect(allocateBeats(5, [1, 1, 1], [3, 3, 3]).reduce((a, b) => a + b, 0)).toBe(5);
  });

  it("lists cut times without 0 and the end", () => {
    const cuts = cutTimesSec(sb);
    expect(cuts).toHaveLength(sb.scenes.length - 1);
    expect(cuts[0]).toBeCloseTo(sb.scenes[0]!.durationSec, 3);
  });
});
