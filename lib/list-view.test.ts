import { describe, expect, it } from "vitest";
import { mergeSavedViews, resolveVisibleColumnKeys, sortRowsBy } from "./list-view";

describe("ListView helpers", () => {
  it("sorts strings numerically and pushes nullish values last", () => {
    const rows = [
      { id: "1", name: "Beta HVAC", count: 10 },
      { id: "2", name: null, count: 2 },
      { id: "3", name: "Alpha Air", count: 30 },
    ];
    const asc = sortRowsBy(rows, "name", "asc", (r, k) => r[k as keyof typeof r]);
    expect(asc.map((r) => r.id)).toEqual(["3", "1", "2"]);

    const descNum = sortRowsBy(rows, "count", "desc", (r, k) => r[k as keyof typeof r]);
    expect(descNum.map((r) => r.id)).toEqual(["3", "1", "2"]);
  });

  it("enforces locked columns when resolving visible columns", () => {
    const all = ["name", "type", "industry", "email", "actions"];
    const resolved = resolveVisibleColumnKeys(all, ["name", "actions"], ["industry"]);
    expect(resolved).toEqual(["name", "industry", "actions"]);
  });

  it("merges built-in views ahead of custom views without id collisions", () => {
    const merged = mergeSavedViews(
      [{ id: "all", name: "All" }],
      [
        { id: "all", name: "Spoofed" },
        { id: "cebu_vrf", name: "Cebu VRF" },
      ]
    );
    expect(merged).toEqual([
      { id: "all", name: "All", isBuiltIn: true },
      { id: "cebu_vrf", name: "Cebu VRF", isBuiltIn: false },
    ]);
  });
});
