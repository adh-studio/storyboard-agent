import { describe, expect, it } from "vitest";
import { detectOnsets, encodeWav, SAMPLE_RATE, synthesizeTrack } from "../src/audio/synth";

describe("music synthesis", () => {
  const spec = { durationSec: 8, bpm: 120, style: "bold" as const, cuts: [2, 4, 6] };

  it("is deterministic and normalized", () => {
    const a = synthesizeTrack(spec);
    const b = synthesizeTrack(spec);
    expect(a.length).toBe(8 * SAMPLE_RATE);
    expect(Buffer.from(a.buffer).equals(Buffer.from(b.buffer))).toBe(true);
    const peak = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak).toBeGreaterThan(0.8);
    expect(peak).toBeLessThanOrEqual(0.9);
  });

  it("writes a valid 16-bit mono WAV", () => {
    const wav = encodeWav(new Float32Array([0, 0.5, -0.5, 1]));
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.toString("ascii", 8, 12)).toBe("WAVE");
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(40)).toBe(8);
    expect(wav.readInt16LE(44 + 6)).toBe(32767);
  });

  it("puts an audible onset on every beat, and the detector tells on-beat from off-beat", () => {
    for (const style of ["playful", "minimal", "bold", "tech"] as const) {
      const samples = synthesizeTrack({ ...spec, style });
      const onsets = detectOnsets(samples, SAMPLE_RATE);
      const near = (t: number) => onsets.some((o) => Math.abs(o - t) <= 0.05);
      for (let b = 1; b < 15; b++) expect(near(b * 0.5), `${style} beat ${b}`).toBe(true);
      // A quarter beat after each beat there is nothing to hit.
      const offBeat = [1, 2, 3, 4, 5, 6].map((b) => b + 0.125);
      expect(offBeat.filter(near).length, style).toBeLessThanOrEqual(1);
    }
  });
});
