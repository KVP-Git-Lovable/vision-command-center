import { describe, expect, it } from "vitest";
import { enabledGoals, setGoalsEnabled } from "@/lib/vision/goals";
import { ruleDescription } from "@/lib/vision/rules";
import { SEE_GROUPS, enabledSee, setIndustry, setSeeEnabled } from "@/lib/vision/see-options";

const blocks = [
  { id: "person", name: "Person" },
  { id: "vehicle", name: "Vehicle" },
];
const ids = (value: Parameters<typeof enabledSee>[0]) => enabledSee(value, blocks).map((o) => o.id);
const items = (id: string) => SEE_GROUPS.find((g) => g.id === id)!.items.map((o) => o.id);

describe("what to see master data", () => {
  it("has unique ids the AI draft accepts and starts with the building blocks", () => {
    const all = SEE_GROUPS.flatMap((g) => g.items.map((o) => o.id));
    expect(new Set(all).size).toBe(all.length);
    expect(all.every((id) => /^[a-z_]{2,60}$/.test(id))).toBe(true);
    expect(ids({ safety: 5 })).toEqual(["person", "vehicle"]);
  });
  it("shows only the picked industry's options and keeps other choices", () => {
    const goals = setGoalsEnabled({ safety: 5 }, ["compliance"], false);
    const start = setSeeEnabled(goals, blocks, ["vehicle"], false);
    const office = setIndustry(start, blocks, "see_office");
    expect(ids(office)).toEqual(["person", ...items("see_office")]);
    const retail = setIndustry(office, blocks, "see_retail");
    expect(ids(retail)).toEqual(["person", ...items("see_retail")]);
    expect(enabledGoals(retail)).toEqual(enabledGoals(goals));
    expect(retail).toMatchObject({ safety: 5 });
  });
  it("switches one option and refuses to switch off the last", () => {
    const office = setIndustry({}, blocks, "see_office");
    expect(ids(setSeeEnabled(office, blocks, ["see_office_phone"], false))).not.toContain(
      "see_office_phone",
    );
    expect(() => setSeeEnabled({}, blocks, ["person", "vehicle"], false)).toThrow("at least one");
  });
  it("tells the AI the label of an industry option only", () => {
    expect(ruleDescription({ primitive: "see_retail_empty_shelf", description: "Aisle 3" })).toBe(
      "What to look for: Empty or low-stock shelf. Aisle 3",
    );
    expect(ruleDescription({ primitive: "person", description: "Aisle 3" })).toBe("Aisle 3");
  });
});
