import { describe, expect, it } from "vitest";
import { parseBrief } from "../src/core/brief";

describe("parseBrief", () => {
  it("reads format, duration, style and category from the text", () => {
    const b = parseBrief("30s product teaser for a coffee app, playful, 9:16");
    expect(b).toMatchObject({ format: "9:16", durationSec: 30, style: "playful", category: "coffee", audio: true });
    expect(b.sources).toMatchObject({ format: "brief", durationSec: "brief", style: "brief" });
  });

  it("understands words for formats and durations", () => {
    expect(parseBrief("a 1 minute YouTube explainer for a bank").format).toBe("16:9");
    expect(parseBrief("a 1 minute YouTube explainer for a bank").durationSec).toBe(60);
    expect(parseBrief("square post for a sneaker shop, 12 seconds").format).toBe("1:1");
    expect(parseBrief("vertical reel for a gym").format).toBe("9:16");
  });

  it("falls back to defaults and lets options win", () => {
    const b = parseBrief("something nice");
    expect(b).toMatchObject({ format: "9:16", durationSec: 20, category: "generic" });
    const o = parseBrief("30s teaser, 9:16, playful", { format: "16:9", durationSec: 12, style: "tech", audio: false });
    expect(o).toMatchObject({ format: "16:9", durationSec: 12, style: "tech", audio: false });
    expect(o.sources.format).toBe("option");
  });

  it("extracts brand names and colors", () => {
    expect(parseBrief('teaser for a meditation app called Stillpoint').brandName).toBe("Stillpoint");
    expect(parseBrief('ad for "Brew Club", calm').brandName).toBe("Brew Club");
    expect(parseBrief("lemonade stand ad, yellow, bold").hue).toBe(50);
    expect(parseBrief("brand color #1e88e5").hue).toBeGreaterThan(200);
  });

  it("clamps durations and detects silent requests", () => {
    expect(parseBrief("2s teaser").durationSec).toBe(6);
    expect(parseBrief("5 minute teaser").durationSec).toBe(60);
    expect(parseBrief("15s teaser, no music").audio).toBe(false);
  });
});
