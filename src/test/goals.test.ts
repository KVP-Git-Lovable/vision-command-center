import { describe, expect, it } from "vitest";
import { GOAL_IDS, enabledGoals, goalWeight, moveGoal, setGoalsEnabled } from "@/lib/vision/goals";

const saved = { safety: 5, security: 4, operations: 3, compliance: 2, customer_experience: 1 };

describe("goal master data", () => {
  it("starts with all five goals", () => {
    expect(enabledGoals(saved)).toEqual(GOAL_IDS);
    expect(enabledGoals(undefined)).toEqual(GOAL_IDS);
  });
  it("switches goals without touching any weight", () => {
    const off = setGoalsEnabled(saved, ["security"], false);
    expect(enabledGoals(off)).not.toContain("security");
    expect(goalWeight(off, "security")).toBe(4);
    const on = setGoalsEnabled(off, ["security"], true);
    expect(enabledGoals(on)).toEqual(GOAL_IDS);
    expect(on).toMatchObject(saved);
  });
  it("refuses to switch off the last goal", () => {
    expect(() => setGoalsEnabled(saved, GOAL_IDS, false)).toThrow("at least one");
  });
  it("moves a goal by swapping weights, also between equal weights", () => {
    const moved = moveGoal(saved, "security", -1);
    expect(moved).toMatchObject({ security: 5, safety: 4 });
    const tied = { ...saved, compliance: 1 };
    expect(enabledGoals(moveGoal(tied, "customer_experience", -1)!).slice(-2)).toEqual([
      "customer_experience",
      "compliance",
    ]);
    expect(moveGoal(saved, "safety", -1)).toBeNull();
  });
});
