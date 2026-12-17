import { describe, expect, it } from "vitest";
import { compressText, reviseDeterministic } from "../src/core/critic";
import { runGuardrails } from "../src/core/guardrails";
import { validateSchema } from "../src/core/schema";
import { plannedStoryboard } from "./helpers";

function fixUntilPass(sb: ReturnType<typeof plannedStoryboard>, rounds = 4) {
  let current = sb;
  const changes: string[] = [];
  for (let i = 0; i < rounds; i++) {
    const g = runGuardrails(current);
    if (g.passed) return { sb: current, changes, rounds: i };
    const r = reviseDeterministic(current, g.issues);
    changes.push(...r.changes);
    current = r.storyboard;
  }
  return { sb: current, changes, rounds, failed: runGuardrails(current).issues };
}

describe("compressText", () => {
  it("never drops the brand name while shortening", () => {
    const out = compressText("Listen on Supersonicwavefest today", 14, ["Supersonicwavefest"]);
    expect(out).toContain("Supersonicwavefest");
  });

  it("keeps short text and never cuts a word", () => {
    expect(compressText("Short.", 20)).toBe("Short.");
    const out = compressText("Your usual is ready the moment you walk in", 24);
    expect(out.length).toBeLessThanOrEqual(24);
    expect("Your usual is ready the moment you walk in".split(" ")).toEqual(expect.arrayContaining(out.replace(".", "").split(" ")));
  });

  it("drops filler words first", () => {
    expect(compressText("Save on every single order", 18)).toBe("Save on order");
  });
});

describe("deterministic critic", () => {
  const brief = "20s launch teaser for a budgeting app, calm, 16:9";

  it("fixes each kind of guardrail failure and records what it changed", () => {
    const broken = plannedStoryboard(brief);
    broken.scenes[0]!.durationSec += 1; // duration
    broken.scenes[1]!.headline = "Budgets that set themselves, so you never have to think about money again"; // length + reading time
    broken.palette.onPrimary = broken.palette.primary; // contrast
    broken.scenes[2]!.textScale = 1.3; // safe area (with a long word below)
    broken.scenes[2]!.headline = "Unbelievablyautomatic";
    broken.scenes[0]!.transitionOut = { type: "fade", durationSec: 1.9 };
    const r = fixUntilPass(broken);
    expect(r.failed).toBeUndefined();
    expect(validateSchema(r.sb).ok).toBe(true);
    expect(r.changes.join("\n")).toMatch(/shortened headline/);
    expect(r.changes.join("\n")).toMatch(/palette\.onPrimary/);
    expect(r.changes.join("\n")).toMatch(/text scale/);
    expect(r.changes.join("\n")).toMatch(/Re-snapped/);
  });

  it("does not mutate its input", () => {
    const sb = plannedStoryboard(brief);
    const before = JSON.stringify(sb);
    sb.scenes[0]!.durationSec += 1;
    const snapshot = JSON.stringify(sb);
    reviseDeterministic(sb, runGuardrails(sb).issues);
    expect(JSON.stringify(sb)).toBe(snapshot);
    expect(snapshot).not.toBe(before);
  });

  it("shrinks text on a measured overflow from QA", () => {
    const sb = plannedStoryboard(brief);
    const id = sb.scenes[0]!.id;
    const r = reviseDeterministic(sb, [{ code: "TEXT_OVERFLOW", severity: "error", sceneId: id, message: "x", data: { ratio: 1.25 } }]);
    expect(r.storyboard.scenes[0]!.textScale).toBeLessThan(0.8);
  });

  it("turns a list without items into a feature", () => {
    const sb = plannedStoryboard("30s product teaser for a coffee app, playful, 9:16");
    const list = sb.scenes.find((s) => s.kind === "list")!;
    list.items = [];
    const r = fixUntilPass(sb);
    expect(r.failed).toBeUndefined();
    expect(r.sb.scenes.find((s) => s.id === list.id)!.kind).toBe("feature");
  });
});
