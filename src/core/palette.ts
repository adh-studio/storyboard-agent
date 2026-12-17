import { hsl } from "./color";
import type { MotionStyle, Palette } from "./schema";

/**
 * Builds a palette from a hue and a motion style. The result is NOT
 * guaranteed to pass the contrast guardrail: some hues (yellows, oranges)
 * give a primary color that white text cannot sit on. That is intentional:
 * the guardrail catches it and the critic repairs it, and the trace shows it.
 */
export function paletteFor(hue: number, style: MotionStyle): Palette {
  const h = hue;
  switch (style) {
    case "playful":
      return {
        background: hsl(h + 8, 85, 95),
        surface: hsl(h + 8, 70, 99),
        primary: hsl(h, 86, 56),
        accent: hsl(h + 165, 70, 58),
        text: hsl(h + 210, 45, 14),
        onPrimary: "#ffffff",
      };
    case "minimal":
      return {
        background: hsl(h + 20, 22, 95),
        surface: hsl(h + 20, 30, 99),
        primary: hsl(h, 32, 30),
        accent: hsl(h + 25, 48, 62),
        text: hsl(h, 16, 12),
        onPrimary: hsl(h + 20, 30, 97),
      };
    case "bold":
      return {
        background: hsl(h + 200, 18, 7),
        surface: hsl(h + 200, 14, 13),
        primary: hsl(h, 92, 56),
        accent: hsl(h + 45, 100, 62),
        text: hsl(h + 200, 20, 97),
        onPrimary: hsl(h, 50, 8),
      };
    case "tech":
      return {
        background: hsl(226, 48, 7),
        surface: hsl(226, 36, 13),
        primary: hsl(h, 84, 62),
        accent: hsl(h + 70, 88, 66),
        text: hsl(222, 35, 96),
        onPrimary: "#070b18",
      };
  }
}
