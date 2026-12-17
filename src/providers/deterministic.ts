import type { BriefSpec } from "../core/brief";
import { reviseDeterministic } from "../core/critic";
import { requiredReadingSec } from "../core/guardrails";
import { paletteFor } from "../core/palette";
import { seededRandom, shuffle } from "../core/random";
import type {
  MotionStyle,
  Scene,
  SceneBackground,
  SceneKind,
  Storyboard,
  TransitionType,
  Visual,
} from "../core/schema";
import { allocateBeats, beatSec, fitBpm } from "../core/timeline";
import { COPY } from "./copy-bank";
import type { Planner, RevisionResult } from "./types";

/** Target tempo per style; the exact bpm is then fitted to the duration. */
export const STYLE_BPM: Record<MotionStyle, number> = { playful: 116, minimal: 84, bold: 128, tech: 108 };

const STYLE_TRANSITIONS: Record<MotionStyle, { type: TransitionType; durationSec: number }[]> = {
  playful: [
    { type: "slide", durationSec: 0.5 },
    { type: "wipe", durationSec: 0.5 },
  ],
  minimal: [{ type: "fade", durationSec: 0.7 }],
  bold: [
    { type: "wipe", durationSec: 0.34 },
    { type: "slide", durationSec: 0.34 },
  ],
  tech: [
    { type: "slide", durationSec: 0.4 },
    { type: "fade", durationSec: 0.4 },
  ],
};

const BACKGROUND_VISUAL: Record<MotionStyle, Visual> = {
  playful: "orbs",
  minimal: "rings",
  bold: "orbs",
  tech: "grid",
};

export function sceneKindsFor(durationSec: number): SceneKind[] {
  if (durationSec <= 8) return ["hook", "feature", "cta"];
  if (durationSec <= 14) return ["hook", "feature", "stat", "cta"];
  if (durationSec <= 22) return ["hook", "feature", "feature", "stat", "cta"];
  if (durationSec <= 34) return ["hook", "feature", "feature", "stat", "list", "cta"];
  return ["hook", "feature", "feature", "stat", "feature", "list", "cta"];
}

function fill(s: string, name: string, noun: string): string {
  return s.replaceAll("{name}", name).replaceAll("{noun}", noun);
}

export function planDeterministic(brief: BriefSpec): Storyboard {
  const rand = seededRandom(brief.text);
  const copy = COPY[brief.category];
  const name = brief.brandName ?? copy.name;
  const hue = brief.hue ?? copy.hue;
  const style = brief.style;
  const kinds = sceneKindsFor(brief.durationSec);
  const transitions = STYLE_TRANSITIONS[style];
  const bgVisual = BACKGROUND_VISUAL[style];
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)]!;

  const featureOrder = shuffle([0, 1, 2], rand);
  let featureIdx = 0;
  let phoneUsed = 0;

  const scenes: Scene[] = kinds.map((kind, i) => {
    const t = transitions[i % transitions.length]!;
    const base = {
      id: `${String(i + 1).padStart(2, "0")}-${kind}`,
      kind,
      durationSec: 1,
      textScale: 1,
      transitionOut: { ...t },
    };
    switch (kind) {
      case "hook":
        return { ...base, headline: fill(pick(copy.hooks), name, brief.productNoun), visual: bgVisual, background: "base" as SceneBackground };
      case "feature": {
        const f = copy.features[featureOrder[featureIdx++ % 3]!]!;
        const usePhone = phoneUsed < 2;
        if (usePhone) phoneUsed++;
        return {
          ...base,
          headline: fill(f.headline, name, brief.productNoun),
          subline: fill(f.subline, name, brief.productNoun),
          visual: usePhone ? ("phone" as Visual) : bgVisual,
          background: (featureIdx % 2 === 0 ? "surface" : "base") as SceneBackground,
        };
      }
      case "stat":
        return {
          ...base,
          headline: copy.stat.headline,
          stat: { value: copy.stat.value, prefix: copy.stat.prefix, suffix: copy.stat.suffix },
          visual: "bars" as Visual,
          background: "base" as SceneBackground,
        };
      case "list":
        return {
          ...base,
          headline: copy.list.headline,
          items: [...copy.list.items],
          visual: "chips" as Visual,
          background: "surface" as SceneBackground,
        };
      case "cta":
        return {
          ...base,
          headline: fill(copy.cta.headline, name, brief.productNoun),
          subline: fill(copy.cta.subline, name, brief.productNoun),
          visual: bgVisual,
          background: "primary" as SceneBackground,
        };
    }
  });

  // Durations: a whole number of beats per scene, weighted by how much there is to read.
  const bpm = fitBpm(brief.durationSec, STYLE_BPM[style]);
  const beat = beatSec(bpm);
  const totalBeats = Math.round((brief.durationSec * bpm) / 60);
  const weights = scenes.map((s) => Math.max(requiredReadingSec(s), 1.6));
  const mins = scenes.map(() => Math.ceil(1.3 / beat));
  const beats = allocateBeats(totalBeats, weights, mins);
  scenes.forEach((s, i) => {
    s.durationSec = Math.round(beats[i]! * beat * 1e6) / 1e6;
  });

  const title = `${name}: ${brief.durationSec}s ${style} teaser (${brief.format})`;
  return {
    version: 1,
    title: title.slice(0, 80),
    brief: brief.text.slice(0, 600),
    format: brief.format,
    fps: 30,
    durationSec: brief.durationSec,
    style,
    palette: paletteFor(hue, style),
    brand: { name, tagline: fill(copy.hooks[0]!, name, brief.productNoun) },
    audio: { enabled: brief.audio, bpm },
    mockupRows: [...copy.rows],
    scenes,
  };
}

export class DeterministicPlanner implements Planner {
  readonly name = "deterministic";
  async plan(brief: BriefSpec): Promise<Storyboard> {
    return planDeterministic(brief);
  }
  async revise(storyboard: Storyboard, issues: import("../core/guardrails").Issue[]): Promise<RevisionResult> {
    return reviseDeterministic(storyboard, issues);
  }
}
