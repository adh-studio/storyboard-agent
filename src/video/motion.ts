import { Easing, interpolate, spring } from "remotion";
import type { MotionStyle } from "../core/schema";

/** Per-style motion language: how fast things enter and how much they bounce. */
export interface MotionSpec {
  /** Delay between words / items, in frames. */
  stagger: number;
  /** Frames for one element to enter. */
  enter: number;
  springConfig: { damping: number; mass: number; stiffness: number };
  /** Distance elements travel on entrance, in px (at 1080 wide). */
  rise: number;
  /** Text appears from behind a mask instead of fading. */
  mask: boolean;
  rotate: number;
}

export const MOTION: Record<MotionStyle, MotionSpec> = {
  playful: { stagger: 3, enter: 18, springConfig: { damping: 11, mass: 0.7, stiffness: 140 }, rise: 70, mask: false, rotate: 6 },
  minimal: { stagger: 4, enter: 26, springConfig: { damping: 200, mass: 1, stiffness: 80 }, rise: 34, mask: false, rotate: 0 },
  bold: { stagger: 2, enter: 12, springConfig: { damping: 18, mass: 0.6, stiffness: 220 }, rise: 120, mask: true, rotate: 0 },
  tech: { stagger: 3, enter: 16, springConfig: { damping: 26, mass: 0.7, stiffness: 170 }, rise: 60, mask: true, rotate: 0 },
};

export const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);

/** 0 -> 1 entrance progress for an element that starts at `delay` frames. */
export function enterProgress(frame: number, fps: number, style: MotionStyle, delay: number): number {
  const m = MOTION[style];
  if (style === "minimal") {
    return interpolate(frame - delay, [0, m.enter], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: EASE_OUT,
    });
  }
  return spring({ frame: frame - delay, fps, config: m.springConfig, durationInFrames: m.enter * 2 });
}

/** Exit progress (0 -> 1) over the last `frames` of a sequence. */
export function exitProgress(frame: number, total: number, frames: number): number {
  return interpolate(frame, [total - frames, total], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.in(Easing.cubic),
  });
}

/**
 * Beat envelope: 1 on each beat, decaying quickly. `globalFrame` is the frame
 * in the whole video, so pulses line up with the synthesized kick drum.
 */
export function beatPulse(globalFrame: number, fps: number, bpm: number, decay = 9): number {
  const t = globalFrame / fps;
  const beat = 60 / bpm;
  const since = t - Math.floor(t / beat + 1e-6) * beat;
  return Math.exp(-since * decay);
}
