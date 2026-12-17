import { z } from "zod";
import { FORMATS } from "./formats";

/**
 * The shot list. This is the contract between the planner (deterministic or
 * LLM), the guardrails, the Remotion renderer and the QA step. Everything the
 * renderer draws is derived from this object, so a storyboard is fully
 * reproducible from its JSON.
 */

export const MOTION_STYLES = ["playful", "minimal", "bold", "tech"] as const;
export const SCENE_KINDS = ["hook", "feature", "stat", "list", "cta"] as const;
export const VISUALS = ["phone", "orbs", "rings", "bars", "chips", "grid", "none"] as const;
export const TRANSITIONS = ["fade", "slide", "wipe", "none"] as const;
export const BACKGROUNDS = ["base", "surface", "primary"] as const;

export type MotionStyle = (typeof MOTION_STYLES)[number];
export type SceneKind = (typeof SCENE_KINDS)[number];
export type Visual = (typeof VISUALS)[number];
export type TransitionType = (typeof TRANSITIONS)[number];
export type SceneBackground = (typeof BACKGROUNDS)[number];

const hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "expected a #rrggbb color");

export const PaletteSchema = z.object({
  /** Main background. */
  background: hex,
  /** Cards, phone screen, secondary background. */
  surface: hex,
  /** Brand color, used for the "primary" scene background and buttons. */
  primary: hex,
  /** Highlights, beat pulses, chart bars. */
  accent: hex,
  /** Text on background and surface. */
  text: hex,
  /** Text on the primary color. */
  onPrimary: hex,
});
export type Palette = z.infer<typeof PaletteSchema>;

export const TransitionSchema = z.object({
  type: z.enum(TRANSITIONS),
  durationSec: z.number().min(0).max(2),
});
export type Transition = z.infer<typeof TransitionSchema>;

export const SceneSchema = z.object({
  id: z.string().min(1).max(40),
  kind: z.enum(SCENE_KINDS),
  /** Time between this scene's cut-in and cut-out (cut = middle of a transition). */
  durationSec: z.number().positive().max(60),
  headline: z.string().min(1).max(120),
  subline: z.string().max(160).optional(),
  /** Up to 3 short items, for "list" scenes. */
  items: z.array(z.string().min(1).max(40)).max(3).optional(),
  /** Big number, for "stat" scenes. */
  stat: z
    .object({
      value: z.number(),
      prefix: z.string().max(3).optional(),
      suffix: z.string().max(6).optional(),
    })
    .optional(),
  visual: z.enum(VISUALS),
  background: z.enum(BACKGROUNDS),
  /** Multiplier on the layout's base font size (the critic lowers it on overflow). */
  textScale: z.number().min(0.5).max(1.3).default(1),
  /** Transition into the next scene. Ignored on the last scene. */
  transitionOut: TransitionSchema,
});
export type Scene = z.infer<typeof SceneSchema>;

export const StoryboardSchema = z.object({
  version: z.literal(1),
  title: z.string().min(1).max(80),
  brief: z.string().min(1).max(600),
  format: z.enum(FORMATS),
  fps: z.literal(30),
  durationSec: z.number().min(3).max(90),
  style: z.enum(MOTION_STYLES),
  palette: PaletteSchema,
  brand: z.object({
    name: z.string().min(1).max(32),
    tagline: z.string().max(80).optional(),
  }),
  audio: z.object({
    enabled: z.boolean(),
    bpm: z.number().min(60).max(180),
  }),
  /** Rows shown inside the phone mockup visual. */
  mockupRows: z.array(z.string().min(1).max(32)).max(4).default([]),
  scenes: z.array(SceneSchema).min(1).max(12),
});
export type Storyboard = z.infer<typeof StoryboardSchema>;

export interface SchemaResult {
  ok: boolean;
  storyboard?: Storyboard;
  errors: string[];
}

export function validateSchema(input: unknown): SchemaResult {
  const parsed = StoryboardSchema.safeParse(input);
  if (parsed.success) return { ok: true, storyboard: parsed.data, errors: [] };
  return {
    ok: false,
    errors: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
  };
}
