import type { Format } from "../src/core/formats";
import type { MotionStyle } from "../src/core/schema";

/**
 * Eval set: briefs with what a reasonable creative director would expect.
 * Several are chosen to stress a guardrail (yellow on white, a very long
 * brand name, a 6s spot, no music).
 */
export interface EvalCase {
  id: string;
  brief: string;
  expect: {
    format: Format;
    durationSec: number;
    style: MotionStyle;
    audio: boolean;
    brand?: string;
    scenes: [min: number, max: number];
  };
  /** What this case is meant to exercise. */
  stresses?: string;
}

export const CASES: EvalCase[] = [
  {
    id: "coffee-teaser",
    brief: "30s product teaser for a coffee app, playful, 9:16",
    expect: { format: "9:16", durationSec: 30, style: "playful", audio: true, scenes: [5, 7] },
    stresses: "orange primary that white text cannot sit on (contrast repair)",
  },
  {
    id: "budget-launch",
    brief: "20s launch film for a budgeting app called Ledger, calm and premium, 16:9",
    expect: { format: "16:9", durationSec: 20, style: "minimal", audio: true, brand: "Ledger", scenes: [4, 6] },
  },
  {
    id: "running-square",
    brief: "15s square ad for a running club app, bold and energetic",
    expect: { format: "1:1", durationSec: 15, style: "bold", audio: true, scenes: [4, 5] },
  },
  {
    id: "dev-platform",
    brief: "25s explainer for an AI developer platform called Stackline, tech, vertical",
    expect: { format: "9:16", durationSec: 25, style: "tech", audio: true, brand: "Stackline", scenes: [5, 6] },
    stresses: "mid-tone blue primary: no text color reaches 4.5:1 until the background moves",
  },
  {
    id: "lemonade-yellow",
    brief: "10 second square ad for a lemonade stand, yellow and white, playful",
    expect: { format: "1:1", durationSec: 10, style: "playful", audio: true, scenes: [4, 4] },
    stresses: "yellow palette (contrast) and a short duration (reading time)",
  },
  {
    id: "language-youtube",
    brief: "45s YouTube explainer for a language learning app, friendly",
    expect: { format: "16:9", durationSec: 45, style: "playful", audio: true, scenes: [6, 8] },
  },
  {
    id: "sneaker-drop",
    brief: 'An 8s vertical story for a sneaker drop by "Airlab", bold',
    expect: { format: "9:16", durationSec: 8, style: "bold", audio: true, brand: "Airlab", scenes: [3, 3] },
    stresses: "8 seconds for 3 scenes: copy must be cut to stay readable",
  },
  {
    id: "meditation-silent",
    brief: "Quiet 20s teaser for a meditation app called Stillpoint, no music, square",
    expect: { format: "1:1", durationSec: 20, style: "minimal", audio: false, brand: "Stillpoint", scenes: [4, 6] },
  },
  {
    id: "travel-60",
    brief: "60s landscape launch film for a travel booking platform, elegant",
    expect: { format: "16:9", durationSec: 60, style: "minimal", audio: true, scenes: [7, 8] },
  },
  {
    id: "long-brand",
    brief: "12s teaser for a music festival app called Supersonicwavefest, energetic, 9:16",
    expect: { format: "9:16", durationSec: 12, style: "bold", audio: true, brand: "Supersonicwavefest", scenes: [4, 4] },
    stresses: "an 18-letter brand name in a huge uppercase CTA (safe area)",
  },
  {
    id: "food-6s",
    brief: "6s hook for a food delivery app, playful, 9:16",
    expect: { format: "9:16", durationSec: 6, style: "playful", audio: true, scenes: [3, 3] },
    stresses: "the shortest allowed spot",
  },
];
