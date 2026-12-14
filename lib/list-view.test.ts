import { describe, expect, it } from "vitest";
import {
  buildCsvContent,
  groupRowsByStage,
  mergeSavedViews,
  resolveVisibleColumnKeys,
  sortRowsBy,
} from "./list-view";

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
        { id: "cebu_vrf", name: "Cebu VRF", viewMode: "kanban" },
      ]
    );
    expect(merged).toEqual([
      { id: "all", name: "All", isBuiltIn: true },
      { id: "cebu_vrf", name: "Cebu VRF", viewMode: "kanban", isBuiltIn: false },
    ]);
  });

  it("groups rows by stage and preserves extra unknown stages", () => {
    const grouped = groupRowsByStage(
      [
        { id: "1", status: "New" },
        { id: "2", status: "Won" },
        { id: "3", status: "LegacyStage" },
      ],
      ["New", "Quotation Sent", "Won"],
      (r) => r.status
    );
    expect(grouped.map((g) => [g.stage, g.items.length])).toEqual([
      ["New", 1],
      ["Quotation Sent", 0],
      ["Won", 1],
      ["LegacyStage", 1],
    ]);
  });

  it("formats RFC-4180 CSV with quoted commas and escaped quotes", () => {
    const csv = buildCsvContent(
      ["Company", "Notes"],
      [['Coldprime, Inc.', 'Line "A"']]
    );
    expect(csv).toBe('Company,Notes\n"Coldprime, Inc.","Line ""A"""');
  });
});
