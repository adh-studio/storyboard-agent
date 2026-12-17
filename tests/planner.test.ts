import { describe, expect, it } from "vitest";
import { CATEGORIES, parseBrief } from "../src/core/brief";
import { FORMATS } from "../src/core/formats";
import { runGuardrails } from "../src/core/guardrails";
import { MOTION_STYLES, validateSchema } from "../src/core/schema";
import { planDeterministic, sceneKindsFor } from "../src/providers/deterministic";
import { COPY } from "../src/providers/copy-bank";
import { plannedStoryboard } from "./helpers";

describe("deterministic planner", () => {
  it("is deterministic: same brief, same shot list", () => {
    const a = planDeterministic(parseBrief("30s teaser for a travel app, calm"));
    const b = planDeterministic(parseBrief("30s teaser for a travel app, calm"));
    expect(a).toEqual(b);
  });

  it("produces schema-valid shot lists that start with a hook and end with a CTA", () => {
    const sb = planDeterministic(parseBrief("30s product teaser for a coffee app, playful, 9:16"));
    expect(validateSchema(sb).ok).toBe(true);
    expect(sb.scenes[0]!.kind).toBe("hook");
    expect(sb.scenes.at(-1)!.kind).toBe("cta");
    expect(sb.scenes.at(-1)!.headline).toContain(sb.brand.name);
  });

  it("scales the number of scenes with the duration", () => {
    expect(sceneKindsFor(6)).toHaveLength(3);
    expect(sceneKindsFor(30)).toHaveLength(6);
    expect(sceneKindsFor(60)).toHaveLength(7);
  });

  it("passes the guardrails for every category, format and style after revisions", () => {
    const failures: string[] = [];
    for (const cat of CATEGORIES) {
      const keyword = cat === "generic" ? "product" : COPY[cat].name;
      for (const f of FORMATS) {
        for (const s of MOTION_STYLES) {
          for (const d of [8, 15, 30]) {
            const brief = `${d}s teaser for a ${cat} ${keyword}, ${s}, ${f}`;
            const sb = plannedStoryboard(brief);
            if (!runGuardrails(sb).passed) failures.push(brief);
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });
});
