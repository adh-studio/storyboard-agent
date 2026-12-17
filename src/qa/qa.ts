import { existsSync, statSync } from "node:fs";
import { detectOnsets } from "../audio/synth";
import { FORMAT_SPECS } from "../core/formats";
import type { Issue } from "../core/guardrails";
import type { LayoutMeasurement } from "../core/probe";
import type { Storyboard } from "../core/schema";
import { buildTimeline, cutTimesSec } from "../core/timeline";
import { run } from "../render/ffmpeg";

/**
 * Post-render QA on the actual MP4: container facts from ffprobe, sampled
 * frames decoded by ffmpeg (blank detection), the layout measured inside the
 * render browser (text overflow), and the decoded audio (cuts on beats).
 */

export interface QAOptions {
  /** Render scale used, to know the expected resolution. */
  scale?: number;
  /** Layout measurements logged during the render; undefined = not available. */
  layout?: LayoutMeasurement[];
  /** Frames sampled per second for blank detection. */
  sampleFps?: number;
  maxBytes?: number;
}

export interface QAReport {
  passed: boolean;
  issues: Issue[];
  checks: { name: string; passed: boolean; detail: string }[];
  metrics: {
    durationSec?: number;
    width?: number;
    height?: number;
    codec?: string;
    sizeBytes?: number;
    sampledFrames?: number;
    blankFrames?: number[];
    minFrameStd?: number;
    layoutScenes?: number;
    maxTextRatio?: number;
    cutsOnBeat?: number;
    cuts?: number;
  };
}

interface Probe {
  streams: { codec_type: string; codec_name: string; width?: number; height?: number; duration?: string; nb_frames?: string }[];
  format: { duration?: string; size?: string };
}

export async function probe(path: string): Promise<Probe> {
  const { stdout } = await run("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", path]);
  return JSON.parse(stdout.toString("utf8")) as Probe;
}

/** Decodes frames at `fps` as small grayscale images and returns the luma std-dev of each. */
export async function sampleFrameStats(path: string, fps: number, width = 96): Promise<{ time: number; mean: number; std: number }[]> {
  const info = await probe(path);
  const v = info.streams.find((s) => s.codec_type === "video");
  if (!v?.width || !v.height) return [];
  const h = Math.round((v.height / v.width) * width / 2) * 2;
  const { stdout } = await run("ffmpeg", [
    "-v", "error", "-i", path,
    "-vf", `fps=${fps},scale=${width}:${h},format=gray`,
    "-f", "rawvideo", "pipe:1",
  ]);
  const size = width * h;
  const out: { time: number; mean: number; std: number }[] = [];
  for (let k = 0; (k + 1) * size <= stdout.length; k++) {
    let sum = 0;
    let sq = 0;
    for (let i = k * size; i < (k + 1) * size; i++) {
      const p = stdout[i]!;
      sum += p;
      sq += p * p;
    }
    const mean = sum / size;
    out.push({ time: k / fps, mean, std: Math.sqrt(Math.max(0, sq / size - mean * mean)) });
  }
  return out;
}

export async function decodeAudioMono(path: string, sampleRate = 22050): Promise<Float32Array> {
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", path, "-vn", "-ac", "1", "-ar", String(sampleRate), "-f", "s16le", "pipe:1"]);
  const n = Math.floor(stdout.length / 2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = stdout.readInt16LE(i * 2) / 32768;
  return out;
}

export const QA_LIMITS = {
  /** A frame whose luma std-dev is below this is (nearly) a flat color. */
  blankStd: 2.5,
  /** Allowed difference between the planned and actual duration. */
  durationToleranceSec: 0.07,
  /** A cut counts as on the beat if an audio onset is this close. */
  onsetToleranceSec: 0.05,
  maxBytes: 8 * 1024 * 1024,
};

export async function qaVideo(path: string, sb: Storyboard, opts: QAOptions = {}): Promise<QAReport> {
  const issues: Issue[] = [];
  const checks: QAReport["checks"] = [];
  const metrics: QAReport["metrics"] = {};
  const add = (name: string, found: Issue[], detail: string) => {
    issues.push(...found);
    checks.push({ name, passed: !found.some((i) => i.severity === "error"), detail });
  };

  if (!existsSync(path)) {
    add("file", [{ code: "VIDEO_MISSING", severity: "error", message: `No video at ${path}.` }], "missing");
    return { passed: false, issues, checks, metrics };
  }
  metrics.sizeBytes = statSync(path).size;
  const info = await probe(path);
  const video = info.streams.find((s) => s.codec_type === "video");
  const audio = info.streams.find((s) => s.codec_type === "audio");

  // Container: codec, resolution, duration.
  {
    const found: Issue[] = [];
    const scale = opts.scale ?? 1;
    const spec = FORMAT_SPECS[sb.format];
    const expW = Math.round(spec.width * scale);
    const expH = Math.round(spec.height * scale);
    metrics.codec = video?.codec_name;
    metrics.width = video?.width;
    metrics.height = video?.height;
    if (!video) found.push({ code: "VIDEO_MISSING", severity: "error", message: "File has no video stream." });
    else if (video.width !== expW || video.height !== expH) {
      found.push({ code: "WRONG_RESOLUTION", severity: "error", message: `Resolution ${video.width}x${video.height}, expected ${expW}x${expH}.` });
    }
    const dur = Number(video?.duration ?? info.format.duration ?? 0);
    metrics.durationSec = Math.round(dur * 1000) / 1000;
    const expected = buildTimeline(sb).totalFrames / sb.fps;
    if (Math.abs(dur - expected) > QA_LIMITS.durationToleranceSec) {
      found.push({
        code: "DURATION_DRIFT",
        severity: "error",
        message: `Video lasts ${dur.toFixed(2)}s, the shot list says ${expected.toFixed(2)}s.`,
        data: { actual: dur, expected },
      });
    }
    const maxBytes = opts.maxBytes ?? QA_LIMITS.maxBytes;
    if (metrics.sizeBytes > maxBytes) {
      found.push({ code: "FILE_TOO_LARGE", severity: "warning", message: `File is ${(metrics.sizeBytes / 1e6).toFixed(1)} MB.` });
    }
    add("container", found, `${video?.codec_name ?? "?"} ${video?.width}x${video?.height}, ${dur.toFixed(2)}s`);
  }

  // Frame sampling: no blank (flat) frames anywhere.
  {
    const found: Issue[] = [];
    const stats = await sampleFrameStats(path, opts.sampleFps ?? 2);
    metrics.sampledFrames = stats.length;
    metrics.minFrameStd = stats.length ? Math.round(Math.min(...stats.map((s) => s.std)) * 100) / 100 : undefined;
    const blank = stats.filter((s) => s.std < QA_LIMITS.blankStd);
    metrics.blankFrames = blank.map((b) => b.time);
    for (const b of blank) {
      found.push({
        code: "BLANK_FRAME",
        severity: "error",
        message: `Frame at ${b.time.toFixed(2)}s is a flat color (luma std ${b.std.toFixed(2)}).`,
        data: { timeSec: b.time, std: b.std },
      });
    }
    add("blank frames", found, `${stats.length} frames sampled, ${blank.length} blank`);
  }

  // Layout measured in the render browser.
  {
    const found: Issue[] = [];
    if (!opts.layout) {
      checks.push({ name: "text layout", passed: true, detail: "not available (video rendered elsewhere)" });
    } else {
      const byScene = new Map(opts.layout.map((m) => [m.sceneId, m]));
      metrics.layoutScenes = byScene.size;
      metrics.maxTextRatio = Math.round(Math.max(0, ...opts.layout.map((m) => m.ratio)) * 1000) / 1000;
      for (const s of sb.scenes) {
        const m = byScene.get(s.id);
        if (!m) {
          found.push({ code: "LAYOUT_NOT_MEASURED", severity: "error", sceneId: s.id, message: "No layout measurement was logged for this scene." });
          continue;
        }
        if (m.overflow) {
          found.push({
            code: "TEXT_OVERFLOW",
            severity: "error",
            sceneId: s.id,
            message: `Text block measures ${Math.round(m.content.width)}x${Math.round(m.content.height)} in a ${m.box.width}x${m.box.height} box.`,
            data: { ratio: m.ratio },
          });
        }
        if (!m.fontsReady) {
          found.push({ code: "LAYOUT_NOT_MEASURED", severity: "warning", sceneId: s.id, message: "Fonts were not loaded when the scene was measured." });
        }
      }
      add("text layout", found, `${byScene.size}/${sb.scenes.length} scenes measured, max fill ${metrics.maxTextRatio}`);
    }
  }

  // Audio: present when planned, and every cut lands on an audible onset.
  if (sb.audio.enabled) {
    const found: Issue[] = [];
    if (!audio) {
      found.push({ code: "AUDIO_MISSING", severity: "error", message: "Music was planned but the file has no audio stream." });
      add("audio sync", found, "no audio stream");
    } else {
      const sr = 22050;
      const onsets = detectOnsets(await decodeAudioMono(path, sr), sr);
      const cuts = cutTimesSec(sb);
      let ok = 0;
      for (const c of cuts) {
        const nearest = onsets.reduce((best, o) => (Math.abs(o - c) < Math.abs(best - c) ? o : best), Infinity);
        if (Math.abs(nearest - c) <= QA_LIMITS.onsetToleranceSec) ok++;
        else {
          found.push({
            code: "AUDIO_OFF_BEAT",
            severity: "error",
            message: `No audio onset within ${QA_LIMITS.onsetToleranceSec * 1000}ms of the cut at ${c.toFixed(2)}s.`,
            data: { cut: c },
          });
        }
      }
      metrics.cutsOnBeat = ok;
      metrics.cuts = cuts.length;
      add("audio sync", found, `${ok}/${cuts.length} cuts on an audio onset (${onsets.length} onsets detected)`);
    }
  }

  return { passed: !issues.some((i) => i.severity === "error"), issues, checks, metrics };
}

/** Grid of evenly spaced frames, for reports and READMEs. */
export async function contactSheet(videoPath: string, outPath: string, opts: { columns?: number; count?: number; width?: number } = {}): Promise<string> {
  const info = await probe(videoPath);
  const dur = Number(info.format.duration ?? 1);
  const count = opts.count ?? 6;
  const cols = opts.columns ?? count;
  const rows = Math.ceil(count / cols);
  const fps = count / dur;
  await run("ffmpeg", [
    "-v", "error", "-y", "-i", videoPath,
    "-vf", `fps=${fps.toFixed(5)},scale=${opts.width ?? 240}:-2,tile=${cols}x${rows}:padding=8:margin=8:color=0xf4f3ef`,
    "-frames:v", "1", outPath,
  ]);
  return outPath;
}
