import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseBrief } from "../src/core/brief";
import { reviseDeterministic } from "../src/core/critic";
import { runGuardrails } from "../src/core/guardrails";
import type { Storyboard } from "../src/core/schema";
import { planDeterministic } from "../src/providers/deterministic";

export function tempDir(prefix = "sba-test-"): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function hasFfmpeg(): boolean {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/** Rendering needs Chrome (downloaded by Remotion); CI skips it with SKIP_RENDER_TESTS=1. */
export const renderTestsEnabled = !process.env.SKIP_RENDER_TESTS && hasFfmpeg();

/** Plans a brief and applies the deterministic critic until the guardrails pass. */
export function plannedStoryboard(brief: string, rounds = 4): Storyboard {
  let sb = planDeterministic(parseBrief(brief));
  for (let i = 0; i < rounds; i++) {
    const g = runGuardrails(sb);
    if (g.passed) break;
    sb = reviseDeterministic(sb, g.issues).storyboard;
  }
  return sb;
}
