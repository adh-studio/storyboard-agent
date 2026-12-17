import { writeFileSync } from "node:fs";
import type { MotionStyle } from "../core/schema";
import { seededRandom } from "../core/random";

/**
 * A tiny deterministic music generator. Everything is synthesized from sine
 * waves and seeded noise: no samples, no downloads, no licensing questions.
 *
 * - a transient on every beat (kick, or a soft knock for "minimal"),
 * - a stronger hit plus a short noise swell on every cut, so edits land on the music,
 * - off-beat hats, a bass note per beat and a pad chord per bar (I-V-vi-IV).
 */

export const SAMPLE_RATE = 44100;

export interface TrackSpec {
  durationSec: number;
  bpm: number;
  style: MotionStyle;
  /** Cut times in seconds (excluding 0). */
  cuts: number[];
  seed?: string;
}

const STYLE_SOUND: Record<MotionStyle, { kick: number; hat: number; pad: number; bass: number; root: number }> = {
  playful: { kick: 0.8, hat: 0.18, pad: 0.16, bass: 0.22, root: 60 }, // C
  minimal: { kick: 0.42, hat: 0.07, pad: 0.22, bass: 0.12, root: 57 }, // A
  bold: { kick: 1.0, hat: 0.22, pad: 0.13, bass: 0.3, root: 55 }, // G
  tech: { kick: 0.85, hat: 0.2, pad: 0.15, bass: 0.26, root: 62 }, // D
};

const midiHz = (n: number) => 440 * 2 ** ((n - 69) / 12);

export function synthesizeTrack(spec: TrackSpec): Float32Array {
  const sr = SAMPLE_RATE;
  const n = Math.round(spec.durationSec * sr);
  const out = new Float32Array(n);
  const rand = seededRandom(spec.seed ?? `${spec.style}-${spec.bpm}`);
  const beat = 60 / spec.bpm;
  const snd = STYLE_SOUND[spec.style];
  const totalBeats = Math.round(spec.durationSec / beat);

  const add = (start: number, len: number, fn: (t: number, i: number) => number) => {
    const s0 = Math.max(0, Math.round(start * sr));
    const s1 = Math.min(n, s0 + Math.round(len * sr));
    for (let i = s0; i < s1; i++) out[i]! += fn((i - s0) / sr, i);
  };

  const kick = (at: number, gain: number) =>
    add(at, 0.45, (t) => {
      // Pitch sweeps from 155 Hz down to 45 Hz; phase is the integral of that sweep.
      const phase = 2 * Math.PI * (45 * t + (110 / 28) * (1 - Math.exp(-t * 28)));
      return gain * Math.sin(phase) * Math.exp(-t * 7.5) + gain * 0.25 * Math.exp(-t * 300);
    });

  const noiseBurst = (at: number, len: number, gain: number, decay: number) => {
    let prev = 0;
    add(at, len, (t) => {
      const w = rand() * 2 - 1;
      const hp = w - prev; // first difference: crude high-pass
      prev = w;
      return gain * hp * Math.exp(-t * decay);
    });
  };

  // Chords per bar: I, V, vi, IV (semitone offsets from the root).
  const progression = [
    [0, 4, 7],
    [7, 11, 14],
    [9, 12, 16],
    [5, 9, 12],
  ];

  for (let b = 0; b < totalBeats; b++) {
    const at = b * beat;
    kick(at, snd.kick * (b % 4 === 0 ? 1 : 0.85));
    noiseBurst(at + beat / 2, 0.08, snd.hat, 60);
    // Bass: chord root, one octave down, short pluck.
    const chord = progression[Math.floor(b / 4) % 4]!;
    const bassHz = midiHz(snd.root - 24 + chord[0]!);
    add(at, beat * 0.9, (t) => snd.bass * Math.sin(2 * Math.PI * bassHz * t) * Math.exp(-t * 4) * Math.min(1, t * 200));
  }

  // Pad: one chord per bar, slow attack and release, slightly detuned.
  const bar = beat * 4;
  for (let k = 0; k * bar < spec.durationSec; k++) {
    const chord = progression[k % 4]!;
    add(k * bar, bar + 0.3, (t) => {
      const env = Math.min(1, t / 0.35) * Math.min(1, (bar + 0.3 - t) / 0.4);
      let v = 0;
      for (const semi of chord) {
        const hz = midiHz(snd.root + semi);
        v += Math.sin(2 * Math.PI * hz * t) + 0.5 * Math.sin(2 * Math.PI * hz * 1.003 * t);
      }
      return (snd.pad / chord.length) * env * v;
    });
  }

  // Cut accents: a stronger kick and a short noise swell leading into the cut.
  for (const c of spec.cuts) {
    kick(c, snd.kick * 0.6);
    let prev = 0;
    add(c - 0.25, 0.25, (t) => {
      const w = rand() * 2 - 1;
      const hp = w - prev;
      prev = w;
      return 0.16 * hp * (t / 0.25) ** 2;
    });
  }

  // Master: fade out, soft clip, normalize to -1 dBFS.
  const fadeOut = Math.min(1.2, spec.durationSec * 0.1);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const fade = Math.min(1, t / 0.02) * Math.min(1, (spec.durationSec - t) / fadeOut);
    out[i] = Math.tanh(out[i]! * 0.9) * fade;
    peak = Math.max(peak, Math.abs(out[i]!));
  }
  const gain = peak > 0 ? 0.89 / peak : 1;
  for (let i = 0; i < n; i++) out[i]! *= gain;
  return out;
}

export function encodeWav(samples: Float32Array, sampleRate = SAMPLE_RATE): Buffer {
  const dataLen = samples.length * 2;
  const buf = Buffer.alloc(44 + dataLen);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataLen, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataLen, 40);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]!));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

export function writeTrack(path: string, spec: TrackSpec): void {
  writeFileSync(path, encodeWav(synthesizeTrack(spec)));
}

/**
 * Onset detection on a mono signal: energy in 10 ms windows, an onset where
 * energy jumps well above the recent average. Used by QA to check that the
 * cuts in the final MP4 really land on audible beats.
 */
export function detectOnsets(samples: Float32Array, sampleRate: number): number[] {
  const win = Math.round(sampleRate * 0.01);
  const energies: number[] = [];
  for (let i = 0; i + win <= samples.length; i += win) {
    let e = 0;
    for (let j = i; j < i + win; j++) e += samples[j]! * samples[j]!;
    energies.push(e / win);
  }
  const onsets: number[] = [];
  let last = -1;
  for (let k = 3; k < energies.length; k++) {
    const recent = (energies[k - 1]! + energies[k - 2]! + energies[k - 3]!) / 3;
    if (energies[k]! > recent * 2.2 && energies[k]! > 1e-4 && k - last > 8) {
      onsets.push((k * win) / sampleRate);
      last = k;
    }
  }
  return onsets;
}
