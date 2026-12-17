import { AnthropicPlanner } from "./anthropic";
import { DeterministicPlanner } from "./deterministic";
import type { Planner } from "./types";

export type PlannerName = "deterministic" | "anthropic" | "auto";

/**
 * "auto" (default): Claude when ANTHROPIC_API_KEY is set, otherwise the
 * deterministic template planner. STORYBOARD_PLANNER forces one or the other.
 */
export function defaultPlanner(name: PlannerName = (process.env.STORYBOARD_PLANNER as PlannerName) ?? "auto"): Planner {
  if (name === "anthropic" || (name === "auto" && process.env.ANTHROPIC_API_KEY)) {
    return new AnthropicPlanner();
  }
  return new DeterministicPlanner();
}

export { AnthropicPlanner, DeterministicPlanner };
export type { Planner };
