import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent/agent";
import { planDeterministic } from "../src/providers/deterministic";
import type { Planner } from "../src/providers/types";
import { tempDir } from "./helpers";

describe("agent loop (no render)", () => {
  it("traces parse, plan, schema, guardrails, revise, report and writes the artifacts", async () => {
    const runsDir = tempDir();
    const steps: string[] = [];
    const r = await runAgent("15s launch video for a fintech app, calm, 16:9", { render: false, runsDir, onStep: (s) => steps.push(s.kind) });
    expect(r.report.passed).toBe(true);
    expect(steps[0]).toBe("parse");
    expect(steps).toContain("guardrails");
    expect(steps.at(-1)).toBe("report");
    for (const f of ["trace.json", "trace.html", "storyboard.json", "storyboard.v1.json", "guardrails.json", "report.json", "report.md"]) {
      expect(existsSync(join(r.dir, f)), f).toBe(true);
    }
    const trace = JSON.parse(readFileSync(join(r.dir, "trace.json"), "utf8"));
    expect(trace.steps.length).toBe(steps.length);
    expect(trace.storyboardVersions.length).toBe(1 + steps.filter((s) => s === "revise").length);
    expect(readFileSync(join(r.dir, "trace.html"), "utf8")).toContain("<ol>");
  });

  it("stops before rendering when the guardrails still fail after the revision budget", async () => {
    // A planner whose revisions never fix anything.
    const stubborn: Planner = {
      name: "stubborn",
      plan: async (brief) => {
        const sb = planDeterministic(brief);
        sb.scenes[0]!.headline = "This headline is far too long to read in a short vertical teaser";
        return sb;
      },
      revise: async (sb) => ({ storyboard: sb, changes: [] }),
    };
    const r = await runAgent("15s teaser for a coffee app", { planner: stubborn, maxPlanRevisions: 2, runsDir: tempDir() });
    expect(r.guardrails.passed).toBe(false);
    expect(r.trace.steps.filter((s) => s.kind === "revise")).toHaveLength(2);
    expect(r.trace.steps.some((s) => s.kind === "render")).toBe(false);
    expect(r.report.passed).toBe(false);
    expect(r.report.remainingIssues.join(" ")).toMatch(/TEXT_TOO_LONG/);
  });
});
