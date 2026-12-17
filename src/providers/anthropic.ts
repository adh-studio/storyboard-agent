import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { BriefSpec } from "../core/brief";
import { LIMITS, type Issue } from "../core/guardrails";
import { paletteFor } from "../core/palette";
import { BACKGROUNDS, MOTION_STYLES, SCENE_KINDS, TRANSITIONS, VISUALS, type Storyboard } from "../core/schema";
import { allocateBeats, beatSec, fitBpm } from "../core/timeline";
import { STYLE_BPM } from "./deterministic";
import type { Planner, RevisionResult } from "./types";

/**
 * Optional Claude planner. Only constructed when ANTHROPIC_API_KEY is set
 * (see providers/index.ts). Claude writes the creative part (copy, scene
 * order, visuals, palette); the code then normalizes timing onto the beat
 * grid and the usual guardrails and QA apply unchanged.
 *
 * Any API error, refusal or invalid output becomes an invalid draft, and the
 * agent falls back to the deterministic planner or critic (see agent.ts).
 */

export const DEFAULT_MODEL = "claude-sonnet-5-5";

const hex = z.string().describe("color as #rrggbb");

/** What the model fills in. Looser than StoryboardSchema; normalize() closes the gap. */
export const DraftSchema = z.object({
  title: z.string(),
  brandName: z.string(),
  tagline: z.string(),
  style: z.enum(MOTION_STYLES),
  palette: z.object({ background: hex, surface: hex, primary: hex, accent: hex, text: hex, onPrimary: hex }),
  mockupRows: z.array(z.string()).describe("3 short labels shown inside the phone mockup"),
  scenes: z.array(
    z.object({
      kind: z.enum(SCENE_KINDS),
      weight: z.number().describe("relative screen time, 1 = average"),
      headline: z.string(),
      subline: z.string().nullable(),
      items: z.array(z.string()).nullable(),
      stat: z.object({ value: z.number(), prefix: z.string().nullable(), suffix: z.string().nullable() }).nullable(),
      visual: z.enum(VISUALS),
      background: z.enum(BACKGROUNDS),
      transition: z.enum(TRANSITIONS),
    }),
  ),
  notes: z.string().describe("one or two sentences: what you changed and why (for revisions)"),
});
export type Draft = z.infer<typeof DraftSchema>;

const SYSTEM = `You are the creative planner of a video agent. You turn a short brief into a shot list for a motion-graphics teaser that is rendered in code (React + Remotion). There is no footage: every scene is kinetic typography over a background visual.

Rules the shot list is checked against (be strict, they are enforced in code):
- On-screen text must be readable: about ${LIMITS.wordsPerSecond} words per second plus ${LIMITS.settleSec}s to notice the scene. Keep headlines short (2 to 6 words), sublines under 60 characters, list items 1 to 3 words.
- Headline at most 44 characters for 9:16, 48 for 1:1, 60 for 16:9.
- Contrast: "text" must reach 4.5:1 on "background" and "surface"; "onPrimary" must reach 4.5:1 on "primary".
- Scene kinds: hook (opening line), feature (headline + subline), stat (a number + a short label), list (headline + 2 or 3 items), cta (closing call to action with the brand name).
- Visuals: phone (app mockup, good for features), bars (chart, use with stat), chips (with list), orbs / rings / grid (background fields), none.
- Start with a hook, end with a cta. Use 3 scenes for 6 to 8 seconds, about one scene per 4 to 5 seconds otherwise.
Write like a senior copywriter: concrete, confident, no hype words, no exclamation marks, no em dashes.`;

export interface AnthropicPlannerOptions {
  client?: Pick<Anthropic, "beta">;
  model?: string;
}

export class AnthropicPlanner implements Planner {
  readonly name = "anthropic";
  readonly model: string;
  private clientPromise: Promise<Pick<Anthropic, "beta">>;

  constructor(opts: AnthropicPlannerOptions = {}) {
    this.model = opts.model ?? process.env.STORYBOARD_MODEL ?? DEFAULT_MODEL;
    this.clientPromise = opts.client
      ? Promise.resolve(opts.client)
      : import("@anthropic-ai/sdk").then(({ default: AnthropicClient }) => new AnthropicClient());
  }

  private async draft(prompt: string): Promise<Draft> {
    const client = await this.clientPromise;
    const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
    const response = await client.beta.messages.parse({
      model: this.model,
      max_tokens: 16000,
      system: SYSTEM,
      // Server-side fallback: if a safety classifier declines, the API retries on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(DraftSchema) },
      messages: [{ role: "user", content: prompt }],
    });
    if (response.stop_reason === "refusal") throw new Error("Claude declined the request");
    if (!response.parsed_output) throw new Error(`No structured output (stop_reason ${response.stop_reason})`);
    return response.parsed_output as Draft;
  }

  async plan(brief: BriefSpec): Promise<Storyboard | { error: string }> {
    try {
      const d = await this.draft(
        `Brief: ${brief.text}\n\nParsed parameters (follow them): ${JSON.stringify({
          format: brief.format,
          durationSec: brief.durationSec,
          style: brief.style,
          music: brief.audio,
          brandName: brief.brandName ?? null,
        })}`,
      );
      return normalize(d, brief);
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  }

  async revise(storyboard: Storyboard, issues: Issue[]): Promise<RevisionResult> {
    const prompt = `Revise this shot list so the issues below are fixed. Change as little as possible.\n\nIssues:\n${issues
      .map((i) => `- ${i.code}${i.sceneId ? ` (scene ${i.sceneId})` : ""}: ${i.message}`)
      .join("\n")}\n\nCurrent shot list:\n${JSON.stringify(storyboard)}`;
    const d = await this.draft(prompt);
    const spec: Pick<BriefSpec, "text" | "format" | "durationSec" | "style" | "audio"> = {
      text: storyboard.brief,
      format: storyboard.format,
      durationSec: storyboard.durationSec,
      style: storyboard.style,
      audio: storyboard.audio.enabled,
    };
    const next = normalize(d, spec);
    // Keep the critic's text-scale decisions: the model does not see layout.
    next.scenes.forEach((s, i) => {
      const prev = storyboard.scenes[i];
      if (prev && prev.kind === s.kind) s.textScale = prev.textScale;
    });
    return { storyboard: next, changes: [`Claude revision: ${d.notes}`] };
  }
}

/** Fills the fixed fields and puts the model's relative weights onto the beat grid. */
export function normalize(d: Draft, brief: Pick<BriefSpec, "text" | "format" | "durationSec" | "style" | "audio">): Storyboard {
  const style = d.style ?? brief.style;
  const bpm = fitBpm(brief.durationSec, STYLE_BPM[style]);
  const beat = beatSec(bpm);
  const totalBeats = Math.round((brief.durationSec * bpm) / 60);
  const scenes = d.scenes.slice(0, 12);
  const beats = allocateBeats(
    totalBeats,
    scenes.map((s) => Math.max(0.2, s.weight || 1)),
    scenes.map(() => Math.ceil(1.3 / beat)),
  );
  const isHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);
  const fallback = paletteFor(250, style);
  const palette = Object.fromEntries(
    Object.entries(fallback).map(([k, v]) => [k, isHex((d.palette as Record<string, string>)[k] ?? "") ? (d.palette as Record<string, string>)[k]! : v]),
  ) as Storyboard["palette"];
  return {
    version: 1,
    title: d.title.slice(0, 80) || "Untitled teaser",
    brief: brief.text.slice(0, 600),
    format: brief.format,
    fps: 30,
    durationSec: brief.durationSec,
    style,
    palette,
    brand: { name: d.brandName.slice(0, 32) || "Brand", tagline: d.tagline?.slice(0, 80) },
    audio: { enabled: brief.audio, bpm },
    mockupRows: d.mockupRows.slice(0, 4).map((r) => r.slice(0, 32)).filter(Boolean),
    scenes: scenes.map((s, i) => ({
      id: `${String(i + 1).padStart(2, "0")}-${s.kind}`,
      kind: s.kind,
      durationSec: Math.round(beats[i]! * beat * 1e6) / 1e6,
      headline: s.headline,
      subline: s.subline ?? undefined,
      items: s.items?.length ? s.items.slice(0, 3) : undefined,
      stat: s.stat ? { value: s.stat.value, prefix: s.stat.prefix ?? undefined, suffix: s.stat.suffix ?? undefined } : undefined,
      visual: s.visual,
      background: s.background,
      textScale: 1,
      transitionOut: { type: s.transition, durationSec: s.transition === "none" ? 0 : style === "bold" ? 0.34 : style === "minimal" ? 0.7 : 0.5 },
    })),
  };
}
