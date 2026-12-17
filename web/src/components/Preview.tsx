import { Player } from "@remotion/player";
import { useState } from "react";
import { FORMAT_SPECS } from "../../../src/core/formats";
import { buildTimeline } from "../../../src/core/timeline";
import { StoryboardVideo } from "../../../src/video/StoryboardVideo";
import type { RunReport, Storyboard } from "../api";
import type { Progress } from "../App";

interface Props {
  storyboard: Storyboard;
  video?: string;
  progress?: Progress;
  running: boolean;
  report?: RunReport;
}

const STAGES: Record<string, string> = { queued: "Queued", bundle: "Bundling compositions", render: "Rendering frames", audio: "Mixing music" };

export function Preview({ storyboard, video, progress, running, report }: Props) {
  const [mode, setMode] = useState<"live" | "mp4">("mp4");
  const spec = FORMAT_SPECS[storyboard.format];
  const frames = buildTimeline(storyboard).totalFrames;
  const showMp4 = Boolean(video) && mode === "mp4" && !running;
  const vertical = storyboard.format === "9:16";

  return (
    <div className="preview">
      <div className={`stage ${vertical ? "vertical" : storyboard.format === "1:1" ? "square" : "landscape"}`}>
        {showMp4 ? (
          <video key={video} src={video} controls playsInline loop autoPlay muted className="media" style={{ aspectRatio: `${spec.width} / ${spec.height}` }} />
        ) : (
          <Player
            component={StoryboardVideo}
            inputProps={{ storyboard }}
            durationInFrames={frames}
            fps={storyboard.fps}
            compositionWidth={spec.width}
            compositionHeight={spec.height}
            controls
            loop
            autoPlay
            acknowledgeRemotionLicense
            className="media"
            style={{ width: "100%", aspectRatio: `${spec.width} / ${spec.height}` }}
          />
        )}
      </div>

      <div className="preview-side">
        <div className="card">
          <div className="kv-title">{storyboard.title}</div>
          <dl className="kv">
            <dt>Format</dt>
            <dd>
              {storyboard.format} ({spec.width}x{spec.height})
            </dd>
            <dt>Duration</dt>
            <dd>{storyboard.durationSec}s, {storyboard.scenes.length} scenes</dd>
            <dt>Style</dt>
            <dd className="cap">{storyboard.style}</dd>
            <dt>Music</dt>
            <dd>{storyboard.audio.enabled ? `${storyboard.audio.bpm} bpm, synthesized` : "off"}</dd>
          </dl>
          <div className="swatches">
            {Object.entries(storyboard.palette).map(([k, v]) => (
              <span key={k} className="swatch" style={{ background: v }} title={`${k} ${v}`} />
            ))}
          </div>
        </div>

        {video && !running && (
          <div className="segmented small" role="radiogroup" aria-label="Preview source">
            <button type="button" className={mode === "mp4" ? "on" : ""} onClick={() => setMode("mp4")}>
              Rendered MP4
            </button>
            <button type="button" className={mode === "live" ? "on" : ""} onClick={() => setMode("live")}>
              Live composition
            </button>
          </div>
        )}

        {running && (
          <div className="card progress-card" aria-live="polite">
            <div className="progress-label">
              <span>{STAGES[progress?.stage ?? "queued"] ?? progress?.stage}</span>
              <span>{progress ? `${Math.round(progress.progress * 100)}%` : ""}</span>
            </div>
            <div className="bar">
              <div style={{ width: `${Math.round((progress?.progress ?? 0) * 100)}%` }} />
            </div>
            <p className="hint">The live composition plays while the MP4 renders.</p>
          </div>
        )}

        {report && !running && (
          <div className={`card verdict ${report.passed ? "ok" : "bad"}`}>
            <div className="verdict-title">{report.headline}</div>
            <div className="verdict-meta">
              {report.revisions} revision(s), {report.renders} render(s)
              {report.video ? `, ${(report.video.sizeBytes / 1e6).toFixed(1)} MB` : ""}
            </div>
            {video && (
              <a className="link" href={video} download>
                Download MP4
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
