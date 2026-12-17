/**
 * Output formats and their safe areas.
 *
 * Safe areas are expressed as fractions of the frame. For 9:16 they reserve
 * room for the UI that short-video apps draw on top of the video (caption and
 * action buttons at the bottom, account row at the top, icons on the right).
 */
export const FORMATS = ["9:16", "16:9", "1:1"] as const;
export type Format = (typeof FORMATS)[number];

export interface FormatSpec {
  width: number;
  height: number;
  /** Fractions of width / height kept clear of text. */
  safe: { top: number; right: number; bottom: number; left: number };
  label: string;
}

export const FORMAT_SPECS: Record<Format, FormatSpec> = {
  "9:16": {
    width: 1080,
    height: 1920,
    safe: { top: 0.1, right: 0.1, bottom: 0.18, left: 0.07 },
    label: "Vertical (Reels, Shorts, TikTok)",
  },
  "16:9": {
    width: 1920,
    height: 1080,
    safe: { top: 0.08, right: 0.07, bottom: 0.1, left: 0.07 },
    label: "Landscape (YouTube, web)",
  },
  "1:1": {
    width: 1080,
    height: 1080,
    safe: { top: 0.08, right: 0.08, bottom: 0.1, left: 0.08 },
    label: "Square (feed)",
  },
};

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function safeRect(format: Format): Rect {
  const f = FORMAT_SPECS[format];
  const x = Math.round(f.width * f.safe.left);
  const y = Math.round(f.height * f.safe.top);
  return {
    x,
    y,
    width: Math.round(f.width * (1 - f.safe.left - f.safe.right)),
    height: Math.round(f.height * (1 - f.safe.top - f.safe.bottom)),
  };
}

export function rectContains(outer: Rect, inner: Rect, tolerancePx = 1): boolean {
  return (
    inner.x >= outer.x - tolerancePx &&
    inner.y >= outer.y - tolerancePx &&
    inner.x + inner.width <= outer.x + outer.width + tolerancePx &&
    inner.y + inner.height <= outer.y + outer.height + tolerancePx
  );
}
