import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent/agent";
import { parseBrief } from "../src/core/brief";
import { runGuardrails } from "../src/core/guardrails";
import { validateSchema } from "../src/core/schema";
import { AnthropicPlanner, normalize, type Draft } from "../src/providers/anthropic";
import { defaultPlanner } from "../src/providers";
import { tempDir } from "./helpers";

/** No network: a fake client stands in for the SDK. */
function fakeClient(respond: (params: Record<string, unknown>) => unknown) {
  const calls: Record<string, unknown>[] = [];
  return {
    calls,
    client: { beta: { messages: { parse: async (p: Record<string, unknown>) => (calls.push(p), respond(p)) } } } as never,
  };
}

const draft: Draft = {
  title: "Brewly teaser",
  brandName: "Brewly",
  tagline: "Coffee, minus the queue.",
  style: "playful",
  palette: { background: "#fff4ea", surface: "#fffbf7", primary: "#e8732c", accent: "#4bc6d9", text: "#141a2b", onPrimary: "#141414" },
  mockupRows: ["Oat flat white", "Cinnamon bun", "Cold brew"],
  scenes: [
    { kind: "hook", weight: 1, headline: "Coffee, minus the queue.", subline: null, items: null, stat: null, visual: "orbs", background: "base", transition: "slide" },
    { kind: "feature", weight: 1.3, headline: "Order ahead.", subline: "Ready when you walk in.", items: null, stat: null, visual: "phone", background: "base", transition: "slide" },
    { kind: "cta", weight: 1, headline: "Get Brewly", subline: "Free on iOS and Android", items: null, stat: null, visual: "orbs", background: "primary", transition: "none" },
  ],
  notes: "first draft",
};

describe("Anthropic planner (mocked client)", () => {
  it("is only the default when ANTHROPIC_API_KEY is set", () => {
    const saved = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    expect(defaultPlanner().name).toBe("deterministic");
    process.env.ANTHROPIC_API_KEY = "test-key-not-used";
    expect(defaultPlanner("auto").name).toBe("anthropic");
    expect(defaultPlanner("deterministic").name).toBe("deterministic");
    if (saved === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = saved;
  });

  it("sends a structured-output request to claude-sonnet-5-5 and normalizes the draft", async () => {
    const { client, calls } = fakeClient(() => ({ stop_reason: "end_turn", parsed_output: draft }));
    const planner = new AnthropicPlanner({ client });
    const sb = await planner.plan(parseBrief("12s teaser for a coffee app, playful, 9:16"));
    expect(calls[0]!.model).toBe("claude-sonnet-5-5");
    expect(calls[0]).toHaveProperty("output_config.format");
    const v = validateSchema(sb);
    expect(v.ok).toBe(true);
    expect(v.storyboard!.scenes.reduce((a, s) => a + s.durationSec, 0)).toBeCloseTo(12, 2);
    expect(runGuardrails(v.storyboard!).issues.map((i) => i.code)).not.toContain("OFF_BEAT");
  });

  it("returns an invalid draft on refusal so the agent falls back to templates", async () => {
    const { client } = fakeClient(() => ({ stop_reason: "refusal", parsed_output: null }));
    const r = await runAgent("12s teaser for a coffee app, playful, 9:16", {
      planner: new AnthropicPlanner({ client }),
      render: false,
      runsDir: tempDir(),
    });
    const schemaStep = r.trace.steps.find((s) => s.kind === "schema")!;
    expect(schemaStep.status).toBe("fail");
    expect(schemaStep.summary).toMatch(/fell back/);
    expect(r.guardrails.passed).toBe(true);
  });

  it("falls back to the deterministic critic when a revision call fails", async () => {
    let n = 0;
    const tooLong = { ...draft, scenes: draft.scenes.map((s, i) => (i === 1 ? { ...s, headline: "An overly long headline that nobody can read in time" } : s)) };
    const { client } = fakeClient(() => {
      n++;
      if (n === 1) return { stop_reason: "end_turn", parsed_output: tooLong };
      throw new Error("network down");
    });
    const r = await runAgent("12s teaser for a coffee app, playful, 9:16", { planner: new AnthropicPlanner({ client }), render: false, runsDir: tempDir() });
    const revise = r.trace.steps.find((s) => s.kind === "revise")!;
    expect(revise.summary).toMatch(/deterministic critic/);
    expect(r.guardrails.passed).toBe(true);
  });

  it("normalize() keeps model weights but snaps to whole beats", () => {
    const sb = normalize(draft, parseBrief("15s teaser, playful, 9:16"));
    const beat = 60 / sb.audio.bpm;
    for (const s of sb.scenes) expect(Math.abs(s.durationSec / beat - Math.round(s.durationSec / beat))).toBeLessThan(1e-4);
    expect(sb.scenes[1]!.durationSec).toBeGreaterThan(sb.scenes[0]!.durationSec);
  });
});
