import { contrastRatio, ensureContrast, hsl, luminance, mix, rgbToHsl } from "./color";
import { LIMITS, requiredReadingSec, sceneColors, type Issue } from "./guardrails";
import type { Palette, Scene, Storyboard } from "./schema";
import { allocateBeats, beatSec } from "./timeline";

/**
 * Deterministic critic: maps each issue code to a concrete edit of the shot
 * list. Used as the default reviser, and as the fallback when an LLM revision
 * is invalid. Every edit is recorded so the trace explains the revision.
 */

/** Matches the schema's lower bound for `textScale`. */
const MIN_TEXT_SCALE = 0.5;

const FILLER = new Set(["your", "the", "a", "an", "every", "single", "really", "just", "all", "very", "actually", "that", "so"]);

/**
 * Shortens text to at most `max` characters without cutting a word in half.
 * Words in `keep` (the brand name) are never dropped.
 */
export function compressText(text: string, max: number, keep: string[] = []): string {
  if (text.length <= max) return text;
  const protectedWords = new Set(keep.flatMap((k) => k.toLowerCase().split(/\s+/)));
  const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const isKept = (w: string) => protectedWords.has(norm(w));
  const words = text.split(/\s+/);
  // Drop filler words first (from the end, keep the first word).
  for (let i = words.length - 1; i > 0 && words.join(" ").length > max; i--) {
    if (FILLER.has(norm(words[i]!)) && !isKept(words[i]!)) words.splice(i, 1);
  }
  let out = words.join(" ");
  if (out.length <= max) return out;
  // Then keep words from the start while they fit, always keeping protected words.
  const kept: string[] = [];
  let len = words.filter(isKept).join(" ").length;
  for (const w of words) {
    if (isKept(w)) kept.push(w);
    else if (len + w.length + 1 <= max) {
      kept.push(w);
      len += w.length + 1;
    }
  }
  out = kept.join(" ").replace(/[,;:\s-]+$/, "");
  if (!/[.!?]$/.test(out) && /[.!?]$/.test(text)) out += ".";
  return out;
}

function toBeats(sb: Storyboard): number[] {
  const beat = beatSec(sb.audio.bpm);
  return sb.scenes.map((s) => Math.max(1, Math.round(s.durationSec / beat)));
}

function applyBeats(sb: Storyboard, beats: number[]): void {
  const beat = beatSec(sb.audio.bpm);
  sb.scenes.forEach((s, i) => {
    s.durationSec = Math.round(beats[i]! * beat * 1e6) / 1e6;
  });
}

function totalBeats(sb: Storyboard): number {
  return Math.round((sb.durationSec * sb.audio.bpm) / 60);
}

/** Re-snaps every scene to the beat grid, keeping proportions, so durations add up exactly. */
function resnap(sb: Storyboard): void {
  const beat = beatSec(sb.audio.bpm);
  const weights = sb.scenes.map((s) => Math.max(0.1, s.durationSec));
  const mins = sb.scenes.map(() => Math.max(1, Math.ceil(LIMITS.minSceneSec / beat)));
  applyBeats(sb, allocateBeats(totalBeats(sb), weights, mins));
}

/** Moves whole beats from scenes with spare reading time to `target`. Returns beats moved. */
function borrowBeats(sb: Storyboard, target: number, neededSec: number): number {
  const beat = beatSec(sb.audio.bpm);
  const beats = toBeats(sb);
  let need = Math.ceil(neededSec / beat - 1e-9);
  let moved = 0;
  while (need > 0) {
    let donor = -1;
    let bestSlack = 0;
    sb.scenes.forEach((s, i) => {
      if (i === target) return;
      const slack = beats[i]! * beat - Math.max(requiredReadingSec(s), LIMITS.minSceneSec);
      if (slack >= beat && slack > bestSlack) {
        bestSlack = slack;
        donor = i;
      }
    });
    if (donor < 0) break;
    beats[donor]!--;
    beats[target]!++;
    need--;
    moved++;
  }
  applyBeats(sb, beats);
  return moved;
}

/** Finds a text color that keeps headline and softened body text readable on `bg`. */
function fixTextColor(text: string, bg: string, needsBody: boolean): string {
  let candidate = ensureContrast(text, bg, LIMITS.headlineContrast + 0.2);
  if (!needsBody) return candidate;
  for (let i = 0; i < 12; i++) {
    if (contrastRatio(mix(candidate, bg, 0.2), bg) >= LIMITS.bodyContrast) return candidate;
    candidate = ensureContrast(candidate, bg, contrastRatio(candidate, bg) + 0.6);
  }
  return candidate;
}

function readable(text: string, bg: string, needsBody: boolean): boolean {
  return (
    contrastRatio(text, bg) >= LIMITS.headlineContrast &&
    (!needsBody || contrastRatio(mix(text, bg, 0.2), bg) >= LIMITS.bodyContrast)
  );
}

/** Moves `bg` in lightness (keeping its hue) until `text` reads on it. */
function fixBackground(bg: string, text: string, needsBody: boolean): string {
  if (readable(text, bg, needsBody)) return bg;
  const [h, s, l] = rgbToHsl(bg);
  const darker = luminance(text) > 0.5;
  for (let step = 2; step <= 100; step += 2) {
    const candidate = hsl(h, s, darker ? l - step : l + step);
    if (readable(text, candidate, needsBody)) return candidate;
  }
  return bg;
}

function sceneById(sb: Storyboard, id?: string): Scene | undefined {
  return id ? sb.scenes.find((s) => s.id === id) : undefined;
}

export function reviseDeterministic(input: Storyboard, issues: Issue[]): { storyboard: Storyboard; changes: string[] } {
  const sb: Storyboard = structuredClone(input);
  const changes: string[] = [];
  const done = new Set<string>();
  const once = (key: string) => (done.has(key) ? false : (done.add(key), true));
  const ordered = [...issues].sort((a, b) => priority(a) - priority(b));

  for (const issue of ordered) {
    const scene = sceneById(sb, issue.sceneId);
    switch (issue.code) {
      case "DUPLICATE_ID": {
        if (!once("ids")) break;
        sb.scenes.forEach((s, i) => (s.id = `${String(i + 1).padStart(2, "0")}-${s.kind}`));
        changes.push("Renumbered scene ids.");
        break;
      }
      case "MISSING_CONTENT": {
        if (!scene) break;
        if (scene.kind === "list" && (scene.items?.length ?? 0) < 2) {
          scene.kind = "feature";
          scene.items = undefined;
          changes.push(`${scene.id}: list without items turned into a feature scene.`);
        } else if (scene.kind === "stat" && !scene.stat) {
          scene.kind = "feature";
          changes.push(`${scene.id}: stat without a value turned into a feature scene.`);
        }
        break;
      }
      case "TEXT_TOO_LONG": {
        if (!scene) break;
        const field = issue.data?.field === "subline" ? "subline" : "headline";
        const max = Number(issue.data?.max ?? 40);
        const before = scene[field] ?? "";
        const after = compressText(before, max, [sb.brand.name]);
        if (after !== before) {
          scene[field] = after;
          changes.push(`${scene.id}: shortened ${field} "${before}" to "${after}".`);
        }
        break;
      }
      case "LOW_CONTRAST": {
        if (!scene) break;
        const key = scene.background === "primary" ? "onPrimary" : `text-${scene.background}`;
        if (!once(`contrast-${key}`)) break;
        const { bg } = sceneColors(sb.palette, scene);
        const needsBody = sb.scenes.some((s) => s.background === scene.background && (s.subline || s.items?.length));
        const prop: keyof Palette = scene.background === "primary" ? "onPrimary" : "text";
        const before = sb.palette[prop];
        let after = fixTextColor(before, bg, needsBody);
        if (prop === "text") {
          // "text" is shared by base and surface backgrounds: satisfy both.
          after = fixTextColor(after, scene.background === "base" ? sb.palette.surface : sb.palette.background, needsBody);
        }
        if (after !== before) {
          sb.palette[prop] = after;
          changes.push(`palette.${prop}: ${before} -> ${after} for contrast on ${scene.background} (${issue.message})`);
        }
        // Some mid-tone backgrounds cannot carry readable text in any color:
        // then move the background itself away from the text color.
        const bgProp: keyof Palette =
          scene.background === "primary" ? "primary" : scene.background === "surface" ? "surface" : "background";
        const bgBefore = sb.palette[bgProp];
        const bgAfter = fixBackground(bgBefore, sb.palette[prop], needsBody);
        if (bgAfter !== bgBefore) {
          sb.palette[bgProp] = bgAfter;
          changes.push(`palette.${bgProp}: ${bgBefore} -> ${bgAfter} so text stays readable on it.`);
        }
        break;
      }
      case "SAFE_AREA_OVERFLOW":
      case "TEXT_OVERFLOW": {
        if (!scene || !once(`fit-${scene.id}`)) break;
        const ratio = Math.max(1.02, Number(issue.data?.ratio ?? 1.1));
        const before = scene.textScale;
        // Scale down just enough to fit (with 4% margin), never below the schema minimum.
        const next = Math.max(MIN_TEXT_SCALE, Math.floor(before * Math.min(0.94, 0.96 / ratio) * 100) / 100);
        if (next < before) {
          scene.textScale = next;
          changes.push(`${scene.id}: text scale ${before} -> ${next} (${issue.code === "TEXT_OVERFLOW" ? "measured" : "estimated"} overflow ${Math.round(ratio * 100)}%).`);
        } else if (scene.subline) {
          changes.push(`${scene.id}: dropped subline "${scene.subline}" (text already at minimum scale).`);
          scene.subline = undefined;
        } else {
          const h = compressText(scene.headline, Math.max(12, Math.floor(scene.headline.length * 0.75)), [sb.brand.name]);
          changes.push(`${scene.id}: shortened headline to "${h}" (text already at minimum scale).`);
          scene.headline = h;
        }
        break;
      }
      case "READING_TIME":
      case "SCENE_TOO_SHORT": {
        if (!scene || !once(`time-${scene.id}`)) break;
        const need = Math.max(requiredReadingSec(scene), LIMITS.minSceneSec) - scene.durationSec;
        const moved = borrowBeats(sb, sb.scenes.indexOf(scene), need);
        if (moved > 0) changes.push(`${scene.id}: borrowed ${moved} beat(s) from scenes with spare time.`);
        if (requiredReadingSec(scene) > scene.durationSec + 1e-6) {
          if (scene.subline) {
            changes.push(`${scene.id}: dropped subline "${scene.subline}" to fit reading time.`);
            scene.subline = undefined;
          } else if (scene.items && scene.items.length > 2) {
            changes.push(`${scene.id}: dropped list item "${scene.items[2]}" to fit reading time.`);
            scene.items = scene.items.slice(0, 2);
          } else {
            const h = compressText(scene.headline, Math.max(10, Math.floor(scene.headline.length * 0.7)), [sb.brand.name]);
            if (h !== scene.headline) {
              changes.push(`${scene.id}: shortened headline to "${h}" to fit reading time.`);
              scene.headline = h;
            }
          }
        }
        break;
      }
      case "TRANSITION_TOO_LONG": {
        if (!scene) break;
        const limit = Number(issue.data?.limit ?? 0.3);
        const next = Math.max(0, Math.floor(limit * 0.9 * 15) / 15);
        changes.push(`${scene.id}: transition ${scene.transitionOut.durationSec}s -> ${next}s.`);
        scene.transitionOut.durationSec = next;
        if (next === 0) scene.transitionOut.type = "none";
        break;
      }
      case "DURATION_MISMATCH":
      case "OFF_BEAT":
      case "AUDIO_OFF_BEAT": {
        if (!once("resnap")) break;
        resnap(sb);
        changes.push(`Re-snapped all scenes to the ${sb.audio.bpm} bpm grid so they add up to ${sb.durationSec}s.`);
        break;
      }
      case "BLANK_FRAME": {
        const t = Number(issue.data?.timeSec ?? -1);
        let acc = 0;
        const target = sb.scenes.find((s) => (acc += s.durationSec) > t);
        if (target && once(`blank-${target.id}`)) {
          if (target.visual === "none") target.visual = sb.style === "tech" ? "grid" : "orbs";
          if (target.transitionOut.type === "none") target.transitionOut = { type: "fade", durationSec: 0.4 };
          changes.push(`${target.id}: added a background visual after a blank frame at ${t.toFixed(2)}s.`);
        }
        break;
      }
      default:
        // VIDEO_MISSING, DURATION_DRIFT, WRONG_RESOLUTION, LAYOUT_NOT_MEASURED,
        // AUDIO_MISSING, FILE_TOO_LARGE: not fixable in the shot list.
        if (once(`rerender-${issue.code}`)) changes.push(`${issue.code}: no shot-list change, re-render only.`);
    }
  }
  return { storyboard: sb, changes };
}

/** Structural fixes first, timing last (timing fixes depend on the final copy). */
function priority(i: Issue): number {
  const order: Issue["code"][] = [
    "DUPLICATE_ID",
    "MISSING_CONTENT",
    "TEXT_TOO_LONG",
    "LOW_CONTRAST",
    "SAFE_AREA_OVERFLOW",
    "TEXT_OVERFLOW",
    "BLANK_FRAME",
    "DURATION_MISMATCH",
    "OFF_BEAT",
    "AUDIO_OFF_BEAT",
    "TRANSITION_TOO_LONG",
    "SCENE_TOO_SHORT",
    "READING_TIME",
  ];
  const idx = order.indexOf(i.code);
  return idx < 0 ? order.length : idx;
}
