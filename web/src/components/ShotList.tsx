import { contrastRatio } from "../../../src/core/color";
import { requiredReadingSec, sceneColors } from "../../../src/core/guardrails";
import type { Storyboard } from "../api";

const KIND_COLOR: Record<string, string> = { hook: "#e0a458", feature: "#6c8ebf", stat: "#7bae7f", list: "#b48ead", cta: "#d0735a" };

export function ShotList({ storyboard: sb }: { storyboard: Storyboard }) {
  const total = sb.scenes.reduce((a, s) => a + s.durationSec, 0);
  return (
    <div className="shots">
      <div className="card">
        <div className="timeline" aria-label="Timeline">
          {sb.scenes.map((s) => (
            <div key={s.id} className="seg" style={{ flexGrow: s.durationSec, background: KIND_COLOR[s.kind] }} title={`${s.id}: ${s.durationSec.toFixed(2)}s`}>
              <span>{s.kind}</span>
            </div>
          ))}
        </div>
        <div className="timeline-scale">
          <span>0s</span>
          <span>
            {total.toFixed(1)}s{sb.audio.enabled ? `, ${sb.audio.bpm} bpm grid` : ""}
          </span>
        </div>
      </div>

      <ol className="scene-list">
        {sb.scenes.map((s, i) => {
          const c = sceneColors(sb.palette, s);
          const ratio = contrastRatio(c.text, c.bg);
          const need = requiredReadingSec(s);
          return (
            <li key={s.id} className="card scene">
              <div className="scene-thumb" style={{ background: c.bg, color: c.text }}>
                <span>{String(i + 1).padStart(2, "0")}</span>
              </div>
              <div className="scene-body">
                <div className="scene-head">
                  <span className="pill" style={{ background: KIND_COLOR[s.kind] + "33", color: "#1d1c1a" }}>
                    {s.kind}
                  </span>
                  <span className="mono">{s.durationSec.toFixed(2)}s</span>
                  <span className="muted">visual: {s.visual}</span>
                  {i < sb.scenes.length - 1 && (
                    <span className="muted">
                      then {s.transitionOut.type} {s.transitionOut.durationSec}s
                    </span>
                  )}
                </div>
                <div className="scene-headline">
                  {s.stat ? (
                    <strong>
                      {s.stat.prefix}
                      {s.stat.value}
                      {s.stat.suffix}{" "}
                    </strong>
                  ) : null}
                  {s.headline}
                </div>
                {s.subline && <div className="scene-sub">{s.subline}</div>}
                {s.items && <div className="scene-sub">{s.items.join("  /  ")}</div>}
                <div className="scene-meta">
                  <span>contrast {ratio.toFixed(1)}:1</span>
                  <span>reading time {need.toFixed(1)}s of {s.durationSec.toFixed(1)}s</span>
                  {s.textScale !== 1 && <span>text scale {s.textScale}</span>}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <details className="card json">
        <summary>Storyboard JSON</summary>
        <pre>{JSON.stringify(sb, null, 2)}</pre>
      </details>
    </div>
  );
}
