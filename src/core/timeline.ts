import type { Scene, Storyboard } from "./schema";

/**
 * Timeline math shared by the renderer, the guardrails and QA.
 *
 * A scene's `durationSec` is the time between its cut-in and its cut-out,
 * where a cut sits in the middle of a transition. Each rendered sequence is
 * therefore extended by half of its incoming and half of its outgoing
 * transition, and the overlaps cancel out: the video lasts exactly
 * sum(durationSec), and every cut lands where the shot list says it does
 * (which is what lets cuts sit on the beat grid).
 */

export interface TimelineEntry {
  sceneId: string;
  index: number;
  /** Frame of the cut into this scene (0 for the first). */
  cutIn: number;
  /** Frame of the cut out of this scene. */
  cutOut: number;
  /** Length of the rendered sequence, transitions included. */
  sequenceFrames: number;
  /** Frames of the transition into this scene (0 for the first). */
  transitionInFrames: number;
  /** Frames of the transition out of this scene (0 for the last). */
  transitionOutFrames: number;
  /** First frame at which this scene is fully visible (after its incoming transition). */
  fullyVisibleFrom: number;
}

export interface Timeline {
  fps: number;
  totalFrames: number;
  entries: TimelineEntry[];
}

/** Transition length in frames, forced even so it splits cleanly around the cut. */
export function transitionFrames(scene: Scene, fps: number, isLast: boolean): number {
  if (isLast || scene.transitionOut.type === "none") return 0;
  const f = Math.round(scene.transitionOut.durationSec * fps);
  return f - (f % 2);
}

export function buildTimeline(sb: Pick<Storyboard, "fps" | "scenes">): Timeline {
  const { fps, scenes } = sb;
  const cuts: number[] = [0];
  let acc = 0;
  for (const s of scenes) {
    acc += s.durationSec;
    cuts.push(Math.round(acc * fps));
  }
  const entries: TimelineEntry[] = scenes.map((scene, index) => {
    const tin = index === 0 ? 0 : transitionFrames(scenes[index - 1]!, fps, false);
    const tout = transitionFrames(scene, fps, index === scenes.length - 1);
    const cutIn = cuts[index]!;
    const cutOut = cuts[index + 1]!;
    return {
      sceneId: scene.id,
      index,
      cutIn,
      cutOut,
      sequenceFrames: cutOut - cutIn + tin / 2 + tout / 2,
      transitionInFrames: tin,
      transitionOutFrames: tout,
      fullyVisibleFrom: cutIn + tin / 2,
    };
  });
  return { fps, totalFrames: cuts[cuts.length - 1]!, entries };
}

/** Frame (relative to the scene's own sequence) at which entrance animations have settled. */
export function settleFrame(entry: TimelineEntry, fps: number): number {
  const target = entry.transitionInFrames + Math.round(1.1 * fps);
  return Math.min(target, entry.sequenceFrames - Math.max(1, entry.transitionOutFrames) - 1);
}

export function beatSec(bpm: number): number {
  return 60 / bpm;
}

/**
 * Picks a tempo close to `targetBpm` for which `durationSec` is a whole number
 * of beats, so the last cut and the end of the music line up.
 */
export function fitBpm(durationSec: number, targetBpm: number): number {
  const beats = Math.max(1, Math.round((durationSec * targetBpm) / 60));
  return Math.round(((beats * 60) / durationSec) * 1000) / 1000;
}

/** Distributes a whole number of beats across scenes by weight (largest remainder). */
export function allocateBeats(totalBeats: number, weights: number[], minBeats: number[]): number[] {
  const n = weights.length;
  const base = minBeats.slice();
  let remaining = totalBeats - base.reduce((a, b) => a + b, 0);
  if (remaining < 0) {
    // Not enough beats for the minimums: spread evenly.
    const even = Math.floor(totalBeats / n);
    const out = new Array<number>(n).fill(even);
    for (let i = 0; i < totalBeats - even * n; i++) out[i % n]!++;
    return out;
  }
  const wsum = weights.reduce((a, b) => a + b, 0) || 1;
  const ideal = weights.map((w) => (w / wsum) * remaining);
  const floors = ideal.map(Math.floor);
  const out = base.map((b, i) => b + floors[i]!);
  remaining -= floors.reduce((a, b) => a + b, 0);
  const order = ideal
    .map((v, i) => ({ i, r: v - Math.floor(v) }))
    .sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; k < remaining; k++) out[order[k % n]!.i]!++;
  return out;
}

/** Cut times in seconds (excluding 0 and the end). */
export function cutTimesSec(sb: Pick<Storyboard, "scenes">): number[] {
  const out: number[] = [];
  let acc = 0;
  sb.scenes.slice(0, -1).forEach((s) => {
    acc += s.durationSec;
    out.push(Math.round(acc * 1000) / 1000);
  });
  return out;
}
