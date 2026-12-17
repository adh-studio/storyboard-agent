import { FORMAT_SPECS, safeRect, type Format, type Rect } from "./formats";
import type { MotionStyle, Scene, SceneKind, Visual } from "./schema";

/**
 * Layout shared by the Remotion composition and the guardrails. The renderer
 * draws text exactly inside `textBox` at these font sizes, and the guardrails
 * estimate (before rendering) whether the copy fits there. QA then measures
 * the real DOM during the render, so the estimate is double-checked.
 */

export interface Typography {
  display: string;
  displayWeight: number;
  body: string;
  bodyWeight: number;
  uppercase: boolean;
  letterSpacingEm: number;
  lineHeight: number;
  /** Average glyph advance of the display font in em, used for estimates. */
  avgCharEm: number;
  bodyAvgCharEm: number;
}

export const TYPOGRAPHY: Record<MotionStyle, Typography> = {
  playful: {
    display: "Bricolage Grotesque",
    displayWeight: 800,
    body: "DM Sans",
    bodyWeight: 500,
    uppercase: false,
    letterSpacingEm: -0.025,
    lineHeight: 1.02,
    avgCharEm: 0.54,
    bodyAvgCharEm: 0.5,
  },
  minimal: {
    display: "Fraunces",
    displayWeight: 500,
    body: "Inter",
    bodyWeight: 400,
    uppercase: false,
    letterSpacingEm: -0.02,
    lineHeight: 1.06,
    avgCharEm: 0.5,
    bodyAvgCharEm: 0.5,
  },
  bold: {
    display: "Archivo",
    displayWeight: 900,
    body: "Inter",
    bodyWeight: 500,
    uppercase: true,
    letterSpacingEm: -0.01,
    lineHeight: 0.96,
    avgCharEm: 0.66,
    bodyAvgCharEm: 0.5,
  },
  tech: {
    display: "Space Grotesk",
    displayWeight: 600,
    body: "JetBrains Mono",
    bodyWeight: 400,
    uppercase: false,
    letterSpacingEm: -0.03,
    lineHeight: 1.04,
    avgCharEm: 0.55,
    bodyAvgCharEm: 0.6,
  },
};

/** Visuals drawn in their own box (the others are background layers behind the text). */
export const BOXED_VISUALS: ReadonlySet<Visual> = new Set(["phone", "bars"]);

const HEADLINE_BASE: Record<Format, Record<SceneKind, number>> = {
  "9:16": { hook: 150, feature: 110, stat: 78, list: 104, cta: 140 },
  "16:9": { hook: 164, feature: 104, stat: 72, list: 100, cta: 150 },
  "1:1": { hook: 112, feature: 84, stat: 60, list: 78, cta: 104 },
};
const SUBLINE_BASE: Record<Format, number> = { "9:16": 46, "16:9": 40, "1:1": 36 };
const ITEM_BASE: Record<Format, number> = { "9:16": 54, "16:9": 46, "1:1": 40 };
const STAT_BASE: Record<Format, number> = { "9:16": 320, "16:9": 300, "1:1": 230 };

export interface SceneLayout {
  frame: { width: number; height: number };
  safe: Rect;
  textBox: Rect;
  visualBox: Rect | null;
  align: "left" | "center";
  headlineSize: number;
  sublineSize: number;
  itemSize: number;
  statSize: number;
  gap: number;
}

export function sceneLayout(
  format: Format,
  style: MotionStyle,
  scene: Pick<Scene, "kind" | "visual" | "textScale">,
): SceneLayout {
  const spec = FORMAT_SPECS[format];
  const safe = safeRect(format);
  const k = scene.textScale ?? 1;
  const styleScale = style === "bold" ? 0.92 : 1;
  const boxed = BOXED_VISUALS.has(scene.visual);
  const centered = scene.kind === "hook" || scene.kind === "cta" || scene.kind === "stat";

  let textBox: Rect = safe;
  let visualBox: Rect | null = null;

  if (boxed) {
    if (format === "16:9") {
      const tw = Math.round(safe.width * 0.54);
      textBox = { x: safe.x, y: safe.y, width: tw, height: safe.height };
      const vx = safe.x + tw + Math.round(safe.width * 0.06);
      visualBox = { x: vx, y: safe.y, width: safe.x + safe.width - vx, height: safe.height };
    } else {
      const th = Math.round(safe.height * (format === "9:16" ? 0.4 : 0.44));
      textBox = { x: safe.x, y: safe.y, width: safe.width, height: th };
      const vy = safe.y + th + Math.round(safe.height * 0.04);
      // The phone is decoration, not text: it may bleed off the bottom edge.
      const bottom = scene.visual === "phone" ? spec.height + Math.round(spec.height * 0.12) : safe.y + safe.height;
      visualBox = { x: safe.x, y: vy, width: safe.width, height: bottom - vy };
    }
  } else if (format === "16:9" && !centered) {
    textBox = { x: safe.x, y: safe.y, width: Math.round(safe.width * 0.72), height: safe.height };
  }

  const r = (n: number) => Math.round(n * k * styleScale);
  return {
    frame: { width: spec.width, height: spec.height },
    safe,
    textBox,
    visualBox,
    align: centered && !boxed ? "center" : "left",
    headlineSize: r(HEADLINE_BASE[format][scene.kind]),
    sublineSize: Math.round(SUBLINE_BASE[format] * Math.min(1, k)),
    itemSize: Math.round(ITEM_BASE[format] * Math.min(1, k)),
    statSize: r(STAT_BASE[format]),
    gap: Math.round(SUBLINE_BASE[format] * 0.7),
  };
}

export interface TextEstimate {
  lines: number;
  width: number;
  height: number;
  longestWordWidth: number;
}

/** Greedy word wrap with an average glyph width. Deliberately simple and fast. */
export function estimateText(
  text: string,
  fontSize: number,
  avgCharEm: number,
  maxWidth: number,
  lineHeight: number,
  letterSpacingEm = 0,
): TextEstimate {
  const charW = fontSize * (avgCharEm + letterSpacingEm);
  const words = text.split(/\s+/).filter(Boolean);
  const spaceW = fontSize * 0.28;
  let lines = words.length ? 1 : 0;
  let lineW = 0;
  let widest = 0;
  let longest = 0;
  for (const w of words) {
    const ww = w.length * charW;
    longest = Math.max(longest, ww);
    const next = lineW === 0 ? ww : lineW + spaceW + ww;
    if (next > maxWidth && lineW > 0) {
      widest = Math.max(widest, lineW);
      lines++;
      lineW = ww;
    } else {
      lineW = next;
    }
  }
  widest = Math.max(widest, lineW);
  return { lines, width: widest, height: lines * fontSize * lineHeight, longestWordWidth: longest };
}

export interface BlockEstimate {
  height: number;
  maxLineWidth: number;
  longestWordWidth: number;
  headlineLines: number;
}

/** Estimated size of the whole text block of a scene, as the renderer stacks it. */
export function estimateSceneText(format: Format, style: MotionStyle, scene: Scene): BlockEstimate {
  const L = sceneLayout(format, style, scene);
  const t = TYPOGRAPHY[style];
  const w = L.textBox.width;
  const headline = t.uppercase ? scene.headline.toUpperCase() : scene.headline;
  const h = estimateText(headline, L.headlineSize, t.avgCharEm, w, t.lineHeight, t.letterSpacingEm);
  // Eyebrow row (brand + scene number), or the logo mark on the CTA.
  const eyebrow =
    scene.kind === "cta" ? L.headlineSize * 1.25 + L.gap * 1.2 : Math.round(L.sublineSize * 0.62) * 1.25 + L.gap * 0.9;
  let height = h.height + eyebrow;
  let maxLineWidth = h.width;
  let longest = h.longestWordWidth;
  if (scene.kind === "stat" && scene.stat) {
    const s = `${scene.stat.prefix ?? ""}${formatStat(scene.stat.value)}${scene.stat.suffix ?? ""}`;
    const sw = s.length * L.statSize * 0.6;
    height += L.statSize * 0.95 + L.gap * 0.5;
    maxLineWidth = Math.max(maxLineWidth, sw);
    longest = Math.max(longest, sw);
  }
  if (scene.subline) {
    const sl = estimateText(scene.subline, L.sublineSize, t.bodyAvgCharEm, w, 1.35);
    height += L.gap + sl.height;
    maxLineWidth = Math.max(maxLineWidth, sl.width);
    longest = Math.max(longest, sl.longestWordWidth);
  }
  if (scene.items?.length) {
    for (const item of scene.items) {
      const it = estimateText(item, L.itemSize, t.bodyAvgCharEm, w - L.itemSize * 2.2, 1.25);
      height += L.gap * 0.6 + it.height + L.itemSize * 0.7;
      maxLineWidth = Math.max(maxLineWidth, it.width + L.itemSize * 2.2);
    }
    height += L.gap * 0.4;
  }
  return { height, maxLineWidth, longestWordWidth: longest, headlineLines: h.lines };
}

export function formatStat(value: number): string {
  if (Number.isInteger(value)) return value.toLocaleString("en-US");
  return value.toFixed(1);
}
