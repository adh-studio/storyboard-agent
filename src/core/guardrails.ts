import { contrastRatio, mix } from "./color";
import { estimateSceneText, sceneLayout } from "./layout";
import type { Palette, Scene, Storyboard } from "./schema";
import { beatSec, cutTimesSec } from "./timeline";

/**
 * Pre-render checks on a shot list. Each check is cheap and deterministic;
 * an "error" blocks rendering until the critic fixes it, a "warning" is
 * reported but does not block.
 */

export type IssueCode =
  | "DURATION_MISMATCH"
  | "SCENE_TOO_SHORT"
  | "READING_TIME"
  | "TEXT_TOO_LONG"
  | "LOW_CONTRAST"
  | "SAFE_AREA_OVERFLOW"
  | "TRANSITION_TOO_LONG"
  | "OFF_BEAT"
  | "MISSING_CONTENT"
  | "DUPLICATE_ID"
  | "PALETTE_FLAT"
  // QA (post-render) codes, produced by src/qa:
  | "VIDEO_MISSING"
  | "DURATION_DRIFT"
  | "WRONG_RESOLUTION"
  | "BLANK_FRAME"
  | "TEXT_OVERFLOW"
  | "LAYOUT_NOT_MEASURED"
  | "AUDIO_MISSING"
  | "AUDIO_OFF_BEAT"
  | "FILE_TOO_LARGE";

export interface Issue {
  code: IssueCode;
  severity: "error" | "warning";
  message: string;
  sceneId?: string;
  data?: Record<string, number | string | boolean>;
}

export interface GuardrailReport {
  passed: boolean;
  issues: Issue[];
  checks: { name: string; passed: boolean }[];
}

export const LIMITS = {
  /** Words a viewer reads per second on screen (about 200 wpm). */
  wordsPerSecond: 3.4,
  /** Time to notice a new scene before reading starts. */
  settleSec: 0.6,
  minSceneSec: 1.2,
  headlineChars: { "9:16": 44, "16:9": 60, "1:1": 48 } as Record<string, number>,
  sublineChars: 90,
  headlineContrast: 3, // WCAG AA, large text
  bodyContrast: 4.5, // WCAG AA, normal text
  durationToleranceSec: 1 / 30,
} as const;

export function sceneColors(palette: Palette, scene: Pick<Scene, "background">) {
  const bg =
    scene.background === "primary"
      ? palette.primary
      : scene.background === "surface"
        ? palette.surface
        : palette.background;
  const text = scene.background === "primary" ? palette.onPrimary : palette.text;
  // Sublines are drawn slightly softer than headlines (20% towards the background).
  const subtle = mix(text, bg, 0.2);
  return { bg, text, subtle };
}

export function wordCount(scene: Scene): number {
  const parts = [scene.headline, scene.subline ?? "", ...(scene.items ?? [])];
  return parts.join(" ").split(/\s+/).filter(Boolean).length;
}

export function requiredReadingSec(scene: Scene): number {
  return LIMITS.settleSec + wordCount(scene) / LIMITS.wordsPerSecond;
}

export function runGuardrails(sb: Storyboard): GuardrailReport {
  const issues: Issue[] = [];
  const checks: { name: string; passed: boolean }[] = [];
  const check = (name: string, found: Issue[]) => {
    checks.push({ name, passed: !found.some((i) => i.severity === "error") });
    issues.push(...found);
  };

  // 1. Total duration matches the brief.
  {
    const total = sb.scenes.reduce((a, s) => a + s.durationSec, 0);
    const found: Issue[] = [];
    if (Math.abs(total - sb.durationSec) > LIMITS.durationToleranceSec) {
      found.push({
        code: "DURATION_MISMATCH",
        severity: "error",
        message: `Scenes add up to ${total.toFixed(2)}s, the brief asks for ${sb.durationSec}s.`,
        data: { total, target: sb.durationSec },
      });
    }
    check("total duration", found);
  }

  // 2. Unique ids and required content per scene kind.
  {
    const found: Issue[] = [];
    const seen = new Set<string>();
    for (const s of sb.scenes) {
      if (seen.has(s.id)) {
        found.push({ code: "DUPLICATE_ID", severity: "error", sceneId: s.id, message: `Scene id "${s.id}" is used twice.` });
      }
      seen.add(s.id);
      if (s.kind === "list" && !(s.items && s.items.length >= 2)) {
        found.push({ code: "MISSING_CONTENT", severity: "error", sceneId: s.id, message: "A list scene needs 2 or 3 items." });
      }
      if (s.kind === "stat" && !s.stat) {
        found.push({ code: "MISSING_CONTENT", severity: "error", sceneId: s.id, message: "A stat scene needs a stat value." });
      }
    }
    check("scene structure", found);
  }

  // 3. Readability: copy length and time on screen.
  {
    const found: Issue[] = [];
    const maxHead = LIMITS.headlineChars[sb.format] ?? 48;
    for (const s of sb.scenes) {
      if (s.headline.length > maxHead) {
        found.push({
          code: "TEXT_TOO_LONG",
          severity: "error",
          sceneId: s.id,
          message: `Headline is ${s.headline.length} characters (max ${maxHead} for ${sb.format}).`,
          data: { field: "headline", length: s.headline.length, max: maxHead },
        });
      }
      if (s.subline && s.subline.length > LIMITS.sublineChars) {
        found.push({
          code: "TEXT_TOO_LONG",
          severity: "error",
          sceneId: s.id,
          message: `Subline is ${s.subline.length} characters (max ${LIMITS.sublineChars}).`,
          data: { field: "subline", length: s.subline.length, max: LIMITS.sublineChars },
        });
      }
      if (s.durationSec < LIMITS.minSceneSec) {
        found.push({
          code: "SCENE_TOO_SHORT",
          severity: "error",
          sceneId: s.id,
          message: `Scene lasts ${s.durationSec.toFixed(2)}s (min ${LIMITS.minSceneSec}s).`,
        });
      }
      const need = requiredReadingSec(s);
      if (s.durationSec + 1e-6 < need) {
        found.push({
          code: "READING_TIME",
          severity: "error",
          sceneId: s.id,
          message: `${wordCount(s)} words need ${need.toFixed(1)}s on screen, the scene has ${s.durationSec.toFixed(1)}s.`,
          data: { need, have: s.durationSec, words: wordCount(s) },
        });
      }
    }
    check("readability", found);
  }

  // 4. Contrast (WCAG 2.x ratios) for every text color actually drawn.
  {
    const found: Issue[] = [];
    for (const s of sb.scenes) {
      const c = sceneColors(sb.palette, s);
      const head = contrastRatio(c.text, c.bg);
      if (head < LIMITS.headlineContrast) {
        found.push({
          code: "LOW_CONTRAST",
          severity: "error",
          sceneId: s.id,
          message: `Headline contrast ${head.toFixed(2)}:1 is below ${LIMITS.headlineContrast}:1.`,
          data: { ratio: head, min: LIMITS.headlineContrast, target: "headline" },
        });
      }
      if (s.subline || s.items?.length) {
        const body = contrastRatio(c.subtle, c.bg);
        if (body < LIMITS.bodyContrast) {
          found.push({
            code: "LOW_CONTRAST",
            severity: "error",
            sceneId: s.id,
            message: `Body text contrast ${body.toFixed(2)}:1 is below ${LIMITS.bodyContrast}:1.`,
            data: { ratio: body, min: LIMITS.bodyContrast, target: "body" },
          });
        }
      }
    }
    const distinct = new Set(Object.values(sb.palette).map((v) => v.toLowerCase()));
    if (distinct.size < 3) {
      found.push({ code: "PALETTE_FLAT", severity: "warning", message: "Palette has fewer than 3 distinct colors." });
    }
    check("contrast", found);
  }

  // 5. Safe area: estimated text block must fit the layout's text box.
  {
    const found: Issue[] = [];
    for (const s of sb.scenes) {
      const L = sceneLayout(sb.format, sb.style, s);
      const est = estimateSceneText(sb.format, sb.style, s);
      const overW = est.longestWordWidth / L.textBox.width;
      const overH = est.height / L.textBox.height;
      if (overW > 1 || overH > 1) {
        found.push({
          code: "SAFE_AREA_OVERFLOW",
          severity: "error",
          sceneId: s.id,
          message: `Estimated text block exceeds the ${sb.format} safe area (${Math.round(Math.max(overW, overH) * 100)}% of the box).`,
          data: { ratio: Math.max(overW, overH) },
        });
      }
    }
    check("safe area", found);
  }

  // 6. Transitions never eat more than 40% of a neighboring scene.
  {
    const found: Issue[] = [];
    sb.scenes.forEach((s, i) => {
      const next = sb.scenes[i + 1];
      if (!next || s.transitionOut.type === "none") return;
      const limit = 0.4 * Math.min(s.durationSec, next.durationSec);
      if (s.transitionOut.durationSec > limit) {
        found.push({
          code: "TRANSITION_TOO_LONG",
          severity: "error",
          sceneId: s.id,
          message: `Transition of ${s.transitionOut.durationSec}s is longer than 40% of a neighboring scene.`,
          data: { limit },
        });
      }
    });
    check("transitions", found);
  }

  // 7. Cuts on the beat grid when music is on.
  {
    const found: Issue[] = [];
    if (sb.audio.enabled) {
      const beat = beatSec(sb.audio.bpm);
      cutTimesSec(sb).forEach((t, i) => {
        const offset = Math.abs(t / beat - Math.round(t / beat)) * beat;
        if (offset > 1 / sb.fps + 1e-6) {
          found.push({
            code: "OFF_BEAT",
            severity: "error",
            sceneId: sb.scenes[i]!.id,
            message: `Cut at ${t.toFixed(2)}s is ${Math.round(offset * 1000)}ms off the beat grid.`,
            data: { offsetMs: Math.round(offset * 1000) },
          });
        }
      });
    }
    check("beat sync", found);
  }

  return { passed: !issues.some((i) => i.severity === "error"), issues, checks };
}
