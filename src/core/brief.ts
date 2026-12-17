import { FORMATS, type Format } from "./formats";
import { MOTION_STYLES, type MotionStyle } from "./schema";

/**
 * Turns a free-text brief ("30s product teaser for a coffee app, playful,
 * 9:16") into structured parameters. Explicit options always win over what
 * is read from the text.
 */

export interface BriefOptions {
  format?: Format;
  durationSec?: number;
  style?: MotionStyle;
  audio?: boolean;
  brandName?: string;
}

export interface BriefSpec {
  text: string;
  format: Format;
  durationSec: number;
  style: MotionStyle;
  audio: boolean;
  category: Category;
  subject: string;
  productNoun: string;
  brandName?: string;
  hue?: number;
  /** Which fields were set explicitly, read from the text, or defaulted. */
  sources: Record<"format" | "durationSec" | "style" | "audio" | "category", "option" | "brief" | "default">;
}

export const CATEGORIES = [
  "coffee",
  "fitness",
  "finance",
  "travel",
  "food",
  "music",
  "productivity",
  "learning",
  "fashion",
  "wellness",
  "generic",
] as const;
export type Category = (typeof CATEGORIES)[number];

const CATEGORY_KEYWORDS: Record<Exclude<Category, "generic">, string[]> = {
  coffee: ["coffee", "cafe", "café", "espresso", "latte", "barista", "brew", "tea"],
  fitness: ["fitness", "workout", "gym", "running", "run", "training", "sport", "yoga", "cycling"],
  finance: ["finance", "fintech", "bank", "banking", "budget", "budgeting", "expense", "expenses", "money", "invest", "savings", "payments", "crypto"],
  travel: ["travel", "trip", "flight", "hotel", "booking", "vacation", "holiday", "tour"],
  food: ["food", "recipe", "restaurant", "meal", "delivery", "grocery", "kitchen", "cooking", "lemonade", "bakery"],
  music: ["music", "playlist", "concert", "festival", "podcast", "audio", "beat", "album", "dj"],
  productivity: ["productivity", "saas", "project", "task", "workspace", "team", "notes", "calendar", "dashboard", "developer", "api", "b2b", "crm"],
  learning: ["learn", "learning", "course", "language", "school", "education", "study", "tutor"],
  fashion: ["fashion", "clothing", "sneaker", "store", "shop", "apparel", "jewelry", "boutique"],
  wellness: ["wellness", "meditation", "sleep", "mindfulness", "therapy", "skincare", "health", "calm app"],
};

const STYLE_KEYWORDS: Record<MotionStyle, string[]> = {
  playful: ["playful", "fun", "cheerful", "quirky", "bouncy", "friendly", "colorful", "colourful", "joyful", "cute", "whimsical"],
  minimal: ["minimal", "calm", "elegant", "clean", "premium", "luxury", "soft", "serene", "refined", "quiet", "editorial"],
  bold: ["bold", "energetic", "punchy", "hype", "loud", "intense", "dynamic", "aggressive", "high-energy", "sporty"],
  tech: ["tech", "futuristic", "developer", "ai", "data", "sleek", "cyber", "technical", "precise", "dark mode"],
};

const CATEGORY_DEFAULT_STYLE: Record<Category, MotionStyle> = {
  coffee: "playful",
  fitness: "bold",
  finance: "minimal",
  travel: "minimal",
  food: "playful",
  music: "bold",
  productivity: "tech",
  learning: "playful",
  fashion: "minimal",
  wellness: "minimal",
  generic: "minimal",
};

const COLOR_HUES: Record<string, number> = {
  red: 355,
  coral: 12,
  orange: 26,
  amber: 40,
  yellow: 50,
  lime: 85,
  green: 145,
  mint: 160,
  teal: 178,
  cyan: 190,
  blue: 220,
  indigo: 240,
  violet: 262,
  purple: 275,
  magenta: 310,
  pink: 330,
};

function words(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9:+.#é-]+/).filter(Boolean);
}

export function parseFormat(text: string): Format | undefined {
  const t = text.toLowerCase();
  for (const f of FORMATS) if (t.includes(f)) return f;
  if (/\b(vertical|portrait|reels?|tiktok|stor(y|ies)|shorts)\b/.test(t)) return "9:16";
  if (/\b(landscape|horizontal|youtube|widescreen|website hero|web)\b/.test(t)) return "16:9";
  if (/\b(square|feed post|instagram post)\b/.test(t)) return "1:1";
  return undefined;
}

export function parseDuration(text: string): number | undefined {
  const t = text.toLowerCase();
  const sec = t.match(/(\d+(?:\.\d+)?)\s*-?\s*(s|sec|secs|second|seconds)\b/);
  if (sec) return Number(sec[1]);
  const min = t.match(/(\d+(?:\.\d+)?)\s*-?\s*(m|min|minute|minutes)\b/);
  if (min) return Number(min[1]) * 60;
  if (/\b(a|one) minute\b/.test(t)) return 60;
  return undefined;
}

export function parseStyle(text: string): MotionStyle | undefined {
  const ws = new Set(words(text));
  const t = text.toLowerCase();
  let best: { style: MotionStyle; score: number } | undefined;
  for (const style of MOTION_STYLES) {
    const score = STYLE_KEYWORDS[style].filter((k) => (k.includes(" ") || k.includes("-") ? t.includes(k) : ws.has(k))).length;
    if (score > 0 && (!best || score > best.score)) best = { style, score };
  }
  return best?.style;
}

export function parseCategory(text: string): Category | undefined {
  const ws = words(text);
  const t = text.toLowerCase();
  let best: { c: Category; score: number; pos: number } | undefined;
  for (const [c, keys] of Object.entries(CATEGORY_KEYWORDS) as [Category, string[]][]) {
    let score = 0;
    let pos = Infinity;
    for (const k of keys) {
      const idx = k.includes(" ") ? t.indexOf(k) : ws.indexOf(k);
      if (idx >= 0) {
        score++;
        pos = Math.min(pos, idx);
      }
    }
    if (score > 0 && (!best || score > best.score || (score === best.score && pos < best.pos))) {
      best = { c, score, pos };
    }
  }
  return best?.c;
}

export function parseBrandName(text: string): string | undefined {
  const quoted = text.match(/["“']([A-Z][A-Za-z0-9 &.-]{1,24})["”']/);
  if (quoted) return quoted[1]!.trim();
  const called = text.match(/\b(?:called|named|brand(?:ed)?|for)\s+([A-Z][a-zA-Z0-9]{2,20})\b/);
  if (called) return called[1];
  return undefined;
}

export function parseHue(text: string): number | undefined {
  const hexMatch = text.match(/#([0-9a-fA-F]{6})\b/);
  if (hexMatch) {
    const h = hexMatch[1]!;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max === min) return undefined;
    const d = max - min;
    let hue = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return Math.round(hue * 60);
  }
  const ws = words(text);
  for (const w of ws) if (w in COLOR_HUES) return COLOR_HUES[w];
  return undefined;
}

export function parseSubject(text: string): { subject: string; productNoun: string } {
  const m = text.match(/\bfor (?:a |an |the |our |my )?([a-z][a-z -]{2,40}?)(?:[,.;]|\s+(?:that|which|with|in|on|,)|$)/i);
  const subject = (m?.[1] ?? "").trim().toLowerCase();
  const nounMatch = (subject || text.toLowerCase()).match(/\b(app|platform|product|service|store|brand|tool|studio|shop|club|event|course|game)\b/);
  return { subject: subject || "product", productNoun: nounMatch?.[1] ?? "app" };
}

export function parseBrief(text: string, options: BriefOptions = {}): BriefSpec {
  const clean = text.trim().replace(/\s+/g, " ");
  const fmt = parseFormat(clean);
  const dur = parseDuration(clean);
  const sty = parseStyle(clean);
  const cat = parseCategory(clean);
  const noAudio = /\b(no music|no audio|silent|without (music|sound|audio)|mute)\b/i.test(clean);
  const category: Category = cat ?? "generic";
  const durationSec = Math.min(60, Math.max(6, Math.round(options.durationSec ?? dur ?? 20)));
  const { subject, productNoun } = parseSubject(clean);
  const sources: BriefSpec["sources"] = {
    format: options.format ? "option" : fmt ? "brief" : "default",
    durationSec: options.durationSec ? "option" : dur ? "brief" : "default",
    style: options.style ? "option" : sty ? "brief" : "default",
    audio: options.audio !== undefined ? "option" : noAudio ? "brief" : "default",
    category: cat ? "brief" : "default",
  };
  return {
    text: clean,
    format: options.format ?? fmt ?? "9:16",
    durationSec,
    style: options.style ?? sty ?? CATEGORY_DEFAULT_STYLE[category],
    audio: options.audio ?? !noAudio,
    category,
    subject,
    productNoun,
    brandName: options.brandName ?? parseBrandName(clean),
    hue: parseHue(clean),
    sources,
  };
}
