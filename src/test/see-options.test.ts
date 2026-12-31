import { describe, expect, it } from "vitest";
import { enabledGoals, setGoalsEnabled } from "@/lib/vision/goals";
import { ruleDescription } from "@/lib/vision/rules";
import { enabledSee, seeGroups, setSeeEnabled } from "@/lib/vision/see-options";

const blocks = [
  { id: "person", name: "Person" },
  { id: "vehicle", name: "Vehicle" },
];
const ids = (value: Parameters<typeof enabledSee>[0]) => enabledSee(value, blocks).map((o) => o.id);

describe("what to see master data", () => {
  it("has unique ids the AI draft accepts and starts with the building blocks", () => {
    const all = seeGroups(blocks).flatMap((g) => g.items.map((o) => o.id));
    expect(new Set(all).size).toBe(all.length);
    expect(all.every((id) => /^[a-z_]{2,60}$/.test(id))).toBe(true);
    expect(ids({ safety: 5 })).toEqual(["person", "vehicle"]);
  });
  it("switches options without touching goals", () => {
    const goals = setGoalsEnabled({ safety: 5 }, ["retail_loss"], true);
    const next = setSeeEnabled(goals, blocks, ["see_retail_empty_shelf"], true);
    expect(ids(next)).toEqual(["person", "vehicle", "see_retail_empty_shelf"]);
    expect(enabledGoals(next)).toEqual(enabledGoals(goals));
    expect(ids(setSeeEnabled(next, blocks, ["person"], false))).not.toContain("person");
    expect(() => setSeeEnabled({}, blocks, ["person", "vehicle"], false)).toThrow("at least one");
  });
  it("tells the AI the label of an industry option only", () => {
    expect(ruleDescription({ primitive: "see_retail_empty_shelf", description: "Aisle 3" })).toBe(
      "What to look for: Empty or low-stock shelf. Aisle 3",
    );
    expect(ruleDescription({ primitive: "person", description: "Aisle 3" })).toBe("Aisle 3");
  });
});
