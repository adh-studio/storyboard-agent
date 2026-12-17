import { describe, expect, it } from "vitest";
import { runGuardrails, type IssueCode } from "../src/core/guardrails";
import type { Storyboard } from "../src/core/schema";
import { plannedStoryboard } from "./helpers";

const base = () => plannedStoryboard("20s launch teaser for a budgeting app, calm, 16:9");
const codes = (sb: Storyboard) => runGuardrails(sb).issues.map((i) => i.code);
const expectCode = (sb: Storyboard, code: IssueCode) => expect(codes(sb)).toContain(code);

describe("guardrails", () => {
  it("pass on a planned and revised storyboard", () => {
    const g = runGuardrails(base());
    expect(g.passed).toBe(true);
    expect(g.checks.map((c) => c.name)).toEqual([
      "total duration",
      "scene structure",
      "readability",
      "contrast",
      "safe area",
      "transitions",
      "beat sync",
    ]);
  });

  it("catch a total duration that does not match the brief", () => {
    const sb = base();
    sb.scenes[0]!.durationSec += 1;
    expectCode(sb, "DURATION_MISMATCH");
  });

  it("catch headlines that are too long and scenes too short to read", () => {
    const sb = base();
    sb.scenes[1]!.headline = "A headline that keeps going far beyond what anyone can read in a teaser";
    expectCode(sb, "TEXT_TOO_LONG");
    expectCode(sb, "READING_TIME");
  });

  it("catch low contrast, including the softened body text", () => {
    const sb = base();
    sb.palette.text = sb.palette.background;
    expectCode(sb, "LOW_CONTRAST");
    const sb2 = base();
    sb2.palette.onPrimary = sb2.palette.primary;
    expect(runGuardrails(sb2).issues.some((i) => i.code === "LOW_CONTRAST" && i.sceneId?.endsWith("cta"))).toBe(true);
  });

  it("catch text that cannot fit the safe area", () => {
    const sb = base();
    sb.scenes[0]!.headline = "Supercalifragilisticexpialidocious";
    sb.scenes[0]!.textScale = 1.3;
    expectCode(sb, "SAFE_AREA_OVERFLOW");
  });

  it("catch transitions that eat a scene and cuts off the beat", () => {
    const sb = base();
    sb.scenes[0]!.transitionOut = { type: "fade", durationSec: 1.9 };
    expectCode(sb, "TRANSITION_TOO_LONG");
    const sb2 = base();
    sb2.scenes[0]!.durationSec += 0.21;
    sb2.scenes[1]!.durationSec -= 0.21;
    expectCode(sb2, "OFF_BEAT");
    expect(codes(sb2)).not.toContain("DURATION_MISMATCH");
  });

  it("skip the beat check when music is off", () => {
    const sb = base();
    sb.audio.enabled = false;
    sb.scenes[0]!.durationSec += 0.21;
    sb.scenes[1]!.durationSec -= 0.21;
    expect(codes(sb)).not.toContain("OFF_BEAT");
  });

  it("catch missing content for list and stat scenes", () => {
    const sb = plannedStoryboard("30s product teaser for a coffee app, playful, 9:16");
    const list = sb.scenes.find((s) => s.kind === "list")!;
    list.items = ["only one"];
    const stat = sb.scenes.find((s) => s.kind === "stat")!;
    stat.stat = undefined;
    expect(runGuardrails(sb).issues.filter((i) => i.code === "MISSING_CONTENT")).toHaveLength(2);
  });
});
