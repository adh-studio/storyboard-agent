import type { BriefSpec } from "../core/brief";
import type { Issue } from "../core/guardrails";
import type { Storyboard } from "../core/schema";

/**
 * A planner turns a parsed brief into a shot list, and revises a shot list
 * given a list of issues (from guardrails or QA). Implementations:
 * - deterministic: template-based, no network, no cost (default)
 * - anthropic: Claude, used only when ANTHROPIC_API_KEY is set
 */
export interface Planner {
  readonly name: string;
  readonly model?: string;
  plan(brief: BriefSpec): Promise<Storyboard | unknown>;
  revise(storyboard: Storyboard, issues: Issue[]): Promise<RevisionResult>;
}

export interface RevisionResult {
  storyboard: Storyboard;
  /** Human-readable list of what changed, for the trace. */
  changes: string[];
}
