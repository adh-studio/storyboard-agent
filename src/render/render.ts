import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeTrack } from "../audio/synth";
import { FORMAT_SPECS } from "../core/formats";
import type { Storyboard } from "../core/schema";
import { cutTimesSec } from "../core/timeline";
import { LAYOUT_LOG_PREFIX, type LayoutMeasurement } from "../core/probe";
import { run } from "./ffmpeg";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const ENTRY = join(ROOT, "src/video/index.ts");
const CACHE = join(ROOT, ".cache");

export interface RenderOptions {
  outDir: string;
  /** Output scale, 1 = full resolution (1080 wide for 9:16). */
  scale?: number;
  /** x264 constant rate factor; higher = smaller file. */
  crf?: number;
  concurrency?: number;
  onProgress?: (progress: number, stage: "bundle" | "render" | "audio") => void;
  signal?: AbortSignal;
}

export interface RenderResult {
  videoPath: string;
  audioPath?: string;
  width: number;
  height: number;
  frames: number;
  elapsedMs: number;
  layout: LayoutMeasurement[];
  browserErrors: string[];
}

/** Hash of every source file the bundle depends on, so the bundle is rebuilt only when code changes. */
function sourceHash(): string {
  const h = createHash("sha256");
  const walk = (dir: string) => {
    for (const f of readdirSync(dir).sort()) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(f)) h.update(relative(ROOT, p)).update(readFileSync(p));
    }
  };
  for (const d of ["src/video", "src/core", "src/providers"]) walk(join(ROOT, d));
  return h.digest("hex").slice(0, 12);
}

const bundling = new Map<string, Promise<string>>();

export function getBundle(onProgress?: (p: number) => void): Promise<string> {
  // The hash is recomputed on every call: a long-running server must pick up
  // source edits, and another process may have pruned an older bundle.
  const dir = join(CACHE, `bundle-${sourceHash()}`);
  if (existsSync(join(dir, "index.html"))) return Promise.resolve(dir);
  let pending = bundling.get(dir);
  if (!pending) {
    pending = (async () => {
      mkdirSync(CACHE, { recursive: true });
      const tmp = `${dir}.tmp-${process.pid}-${Date.now()}`;
      await bundle({ entryPoint: ENTRY, outDir: tmp, onProgress: (p) => onProgress?.(p / 100) });
      if (existsSync(join(dir, "index.html"))) {
        rmSync(tmp, { recursive: true, force: true }); // another process won the race
      } else {
        rmSync(dir, { recursive: true, force: true });
        renameSync(tmp, dir);
      }
      // Prune bundles of older sources (best effort, never the current one).
      for (const old of readdirSync(CACHE)) {
        const path = join(CACHE, old);
        if (old.startsWith("bundle-") && path !== dir && !old.includes(".tmp-")) rmSync(path, { recursive: true, force: true });
      }
      return dir;
    })().finally(() => bundling.delete(dir));
    bundling.set(dir, pending);
  }
  return pending;
}

export async function renderStoryboard(sb: Storyboard, opts: RenderOptions): Promise<RenderResult> {
  const started = Date.now();
  mkdirSync(opts.outDir, { recursive: true });
  const serveUrl = await getBundle((p) => opts.onProgress?.(p, "bundle"));
  const inputProps = { storyboard: sb };
  const composition = await selectComposition({ serveUrl, id: "Storyboard", inputProps, logLevel: "error" });

  const layout: LayoutMeasurement[] = [];
  const browserErrors: string[] = [];
  const scale = opts.scale ?? 1;
  const silent = join(opts.outDir, sb.audio.enabled ? "video.silent.mp4" : "video.mp4");
  await renderMedia({
    serveUrl,
    composition,
    inputProps,
    codec: "h264",
    crf: opts.crf ?? 23,
    x264Preset: "slow",
    pixelFormat: "yuv420p",
    scale,
    muted: true,
    concurrency: opts.concurrency ?? null,
    outputLocation: silent,
    overwrite: true,
    logLevel: "error",
    cancelSignal: opts.signal ? (cb) => opts.signal!.addEventListener("abort", cb) : undefined,
    onProgress: ({ progress }) => opts.onProgress?.(progress, "render"),
    onBrowserLog: (log) => {
      const text = log.text ?? "";
      const idx = text.indexOf(LAYOUT_LOG_PREFIX);
      if (idx >= 0) {
        try {
          layout.push(JSON.parse(text.slice(idx + LAYOUT_LOG_PREFIX.length)) as LayoutMeasurement);
        } catch {
          browserErrors.push(`unparsable layout log: ${text.slice(0, 120)}`);
        }
      } else if (log.type === "error") {
        browserErrors.push(text.slice(0, 300));
      }
    },
  });

  let videoPath = silent;
  let audioPath: string | undefined;
  if (sb.audio.enabled) {
    opts.onProgress?.(0, "audio");
    audioPath = join(opts.outDir, "music.wav");
    writeTrack(audioPath, { durationSec: sb.durationSec, bpm: sb.audio.bpm, style: sb.style, cuts: cutTimesSec(sb), seed: sb.brief });
    videoPath = join(opts.outDir, "video.mp4");
    await run("ffmpeg", [
      "-y", "-loglevel", "error",
      "-i", silent, "-i", audioPath,
      "-map", "0:v:0", "-map", "1:a:0",
      "-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
      "-movflags", "+faststart",
      videoPath,
    ]);
    rmSync(silent, { force: true });
    opts.onProgress?.(1, "audio");
  }

  const spec = FORMAT_SPECS[sb.format];
  return {
    videoPath,
    audioPath,
    width: Math.round(spec.width * scale),
    height: Math.round(spec.height * scale),
    frames: composition.durationInFrames,
    elapsedMs: Date.now() - started,
    layout: layout.sort((a, b) => a.sceneId.localeCompare(b.sceneId)),
    browserErrors,
  };
}

/**
 * Renders single frames as PNG (used for poster frames and quick visual checks).
 * `atSec` are times in the video; returns the file paths.
 */
export async function renderStills(sb: Storyboard, atSec: number[], outDir: string, scale = 0.5): Promise<string[]> {
  const { renderStill } = await import("@remotion/renderer");
  mkdirSync(outDir, { recursive: true });
  const serveUrl = await getBundle();
  const inputProps = { storyboard: sb };
  const composition = await selectComposition({ serveUrl, id: "Storyboard", inputProps, logLevel: "error" });
  const out: string[] = [];
  for (const t of atSec) {
    const frame = Math.min(composition.durationInFrames - 1, Math.max(0, Math.round(t * sb.fps)));
    const output = join(outDir, `frame-${String(frame).padStart(4, "0")}.png`);
    await renderStill({ serveUrl, composition, inputProps, frame, output, scale, logLevel: "error", overwrite: true });
    out.push(output);
  }
  return out;
}
