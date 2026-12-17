import { useState } from "react";
import { FORMATS, type Format } from "../../../src/core/formats";
import { MOTION_STYLES, type MotionStyle } from "../../../src/core/schema";

export interface FormState {
  brief: string;
  format: Format | "auto";
  style: MotionStyle | "auto";
  durationSec: number | null;
  audio: boolean;
  scale: number;
}

const EXAMPLES = [
  "30s product teaser for a coffee app, playful, 9:16",
  "20s launch film for a budgeting app called Ledger, calm and premium, 16:9",
  "15s square ad for a running club app, bold and energetic",
  "25s explainer for an AI developer platform called Stackline, tech",
];

const FORMAT_BOX: Record<Format, [number, number]> = { "9:16": [9, 16], "16:9": [16, 9], "1:1": [12, 12] };

interface Props {
  busy: boolean;
  onPlan: (f: FormState) => void;
  onGenerate: (f: FormState) => void;
}

export function BriefForm({ busy, onPlan, onGenerate }: Props) {
  const [f, setF] = useState<FormState>({ brief: EXAMPLES[0]!, format: "auto", style: "auto", durationSec: null, audio: true, scale: 0.5 });
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const valid = f.brief.trim().length >= 3;

  return (
    <form
      className="card form"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !busy) onGenerate(f);
      }}
    >
      <label className="label" htmlFor="brief">
        Brief
      </label>
      <textarea id="brief" rows={4} value={f.brief} maxLength={600} onChange={(e) => set("brief", e.target.value)} placeholder="30s teaser for a coffee app, playful, 9:16" />
      <div className="examples" aria-label="Example briefs">
        {EXAMPLES.map((ex) => (
          <button type="button" key={ex} className="chip" onClick={() => set("brief", ex)} title={ex}>
            {ex.split(",")[0]}
          </button>
        ))}
      </div>

      <div className="field">
        <span className="label">Format</span>
        <div className="segmented" role="radiogroup" aria-label="Format">
          <button type="button" role="radio" aria-checked={f.format === "auto"} className={f.format === "auto" ? "on" : ""} onClick={() => set("format", "auto")}>
            Auto
          </button>
          {FORMATS.map((fmt) => {
            const [w, h] = FORMAT_BOX[fmt];
            return (
              <button type="button" role="radio" aria-checked={f.format === fmt} key={fmt} className={f.format === fmt ? "on" : ""} onClick={() => set("format", fmt)}>
                <span className="ratio" style={{ width: w, height: h }} />
                {fmt}
              </button>
            );
          })}
        </div>
      </div>

      <div className="field">
        <span className="label">Motion style</span>
        <div className="segmented wrap" role="radiogroup" aria-label="Motion style">
          {(["auto", ...MOTION_STYLES] as const).map((s) => (
            <button type="button" role="radio" aria-checked={f.style === s} key={s} className={f.style === s ? "on" : ""} onClick={() => set("style", s)}>
              {s === "auto" ? "Auto" : s[0]!.toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="field row">
        <label className="label" htmlFor="duration">
          Duration
        </label>
        <div className="duration">
          <label className="check">
            <input type="checkbox" checked={f.durationSec === null} onChange={(e) => set("durationSec", e.target.checked ? null : 20)} />
            From brief
          </label>
          <input
            id="duration"
            type="range"
            min={6}
            max={60}
            step={1}
            disabled={f.durationSec === null}
            value={f.durationSec ?? 20}
            onChange={(e) => set("durationSec", Number(e.target.value))}
          />
          <output>{f.durationSec === null ? "auto" : `${f.durationSec}s`}</output>
        </div>
      </div>

      <div className="field row">
        <span className="label">Options</span>
        <div className="options">
          <label className="check">
            <input type="checkbox" checked={f.audio} onChange={(e) => set("audio", e.target.checked)} />
            Music, cuts on the beat
          </label>
          <label className="check">
            <input type="checkbox" checked={f.scale === 1} onChange={(e) => set("scale", e.target.checked ? 1 : 0.5)} />
            Full resolution
          </label>
        </div>
      </div>

      <div className="actions">
        <button type="submit" className="btn primary" disabled={!valid || busy}>
          {busy ? "Working..." : "Generate video"}
        </button>
        <button type="button" className="btn" disabled={!valid || busy} onClick={() => onPlan(f)}>
          Plan only
        </button>
      </div>
    </form>
  );
}
