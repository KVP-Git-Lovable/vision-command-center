import { describe, expect, it } from "vitest";
import {
  DEFAULT_GOALS,
  GOAL_IDS,
  enabledGoals,
  goalWeight,
  moveGoal,
  setGoalsEnabled,
} from "@/lib/vision/goals";

const saved = { safety: 5, security: 4, operations: 3, compliance: 2, customer_experience: 1 };

describe("goal master data", () => {
  it("has unique goal ids and starts with the original five", () => {
    expect(new Set(GOAL_IDS).size).toBe(GOAL_IDS.length);
    expect(enabledGoals(saved)).toEqual(DEFAULT_GOALS);
    expect(enabledGoals(undefined)).toEqual(DEFAULT_GOALS);
  });
  it("switches goals without touching any weight", () => {
    const off = setGoalsEnabled(saved, ["security"], false);
    expect(enabledGoals(off)).not.toContain("security");
    expect(goalWeight(off, "security")).toBe(4);
    const on = setGoalsEnabled(off, ["security", "retail_loss"], true);
    expect(enabledGoals(on)).toEqual([...DEFAULT_GOALS, "retail_loss"]);
    expect(on).toMatchObject(saved);
  });
  it("refuses to switch off the last goal", () => {
    expect(() => setGoalsEnabled(saved, DEFAULT_GOALS, false)).toThrow("at least one");
  });
  it("moves a goal by swapping weights, also between equal weights", () => {
    const moved = moveGoal(saved, "security", -1);
    expect(moved).toMatchObject({ security: 5, safety: 4 });
    const more = setGoalsEnabled(saved, ["retail_loss", "retail_queue"], true);
    expect(enabledGoals(moveGoal(more, "retail_queue", -1)!).slice(-2)).toEqual([
      "retail_queue",
      "retail_loss",
    ]);
    expect(moveGoal(saved, "safety", -1)).toBeNull();
  });
});
