import { loadFont as loadArchivo } from "@remotion/google-fonts/Archivo";
import { loadFont as loadBricolage } from "@remotion/google-fonts/BricolageGrotesque";
import { loadFont as loadDMSans } from "@remotion/google-fonts/DMSans";
import { loadFont as loadFraunces } from "@remotion/google-fonts/Fraunces";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadJetBrains } from "@remotion/google-fonts/JetBrainsMono";
import { loadFont as loadSpaceGrotesk } from "@remotion/google-fonts/SpaceGrotesk";
import type { MotionStyle } from "../core/schema";

/**
 * Loads only the fonts a style needs, once per page. `loadFont` registers a
 * delayRender internally, so frames are not captured before the fonts are in.
 */
const loaded = new Set<MotionStyle>();
const subsets: ("latin" | "latin-ext")[] = ["latin", "latin-ext"];

export function ensureFonts(style: MotionStyle): void {
  if (loaded.has(style)) return;
  loaded.add(style);
  switch (style) {
    case "playful":
      loadBricolage("normal", { weights: ["800"], subsets });
      loadDMSans("normal", { weights: ["500", "700"], subsets });
      break;
    case "minimal":
      loadFraunces("normal", { weights: ["500"], subsets });
      loadInter("normal", { weights: ["400", "600"], subsets });
      break;
    case "bold":
      loadArchivo("normal", { weights: ["900"], subsets });
      loadInter("normal", { weights: ["500", "700"], subsets });
      break;
    case "tech":
      loadSpaceGrotesk("normal", { weights: ["600"], subsets });
      loadJetBrains("normal", { weights: ["400", "500"], subsets });
      break;
  }
}
