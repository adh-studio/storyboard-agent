import { describe, expect, it } from "vitest";
import { contrastRatio, ensureContrast, hexToRgb, hsl, rgbToHex, rgbToHsl } from "../src/core/color";

describe("color", () => {
  it("computes WCAG contrast ratios", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    // Known value: #767676 on white is the classic 4.54:1 grey.
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 1);
  });

  it("round-trips hex and hsl", () => {
    expect(rgbToHex(hexToRgb("#3a7bd5"))).toBe("#3a7bd5");
    const [h, s, l] = rgbToHsl("#3a7bd5");
    expect(hsl(h, s, l)).toBe("#3a7bd5");
  });

  it("repairs contrast in the direction with headroom, keeping the hue", () => {
    const fixed = ensureContrast("#f5c542", "#ffffff", 4.5); // yellow on white
    expect(contrastRatio(fixed, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(Math.abs(rgbToHsl(fixed)[0] - rgbToHsl("#f5c542")[0])).toBeLessThan(6);
    const light = ensureContrast("#334455", "#101418", 7);
    expect(contrastRatio(light, "#101418")).toBeGreaterThanOrEqual(7);
  });
});
