import { describe, expect, it } from "vitest";
import { diffRevisionLines } from "./diff";

describe("quotation revision diff", () => {
  it("detects added, removed, changed, and unchanged BOQ lines", () => {
    const rev1 = [
      {
        id: "1",
        section: "Ground Floor",
        category: "A. EQUIPMENT",
        description: "VRV Outdoor Unit 10HP",
        quantity: "2",
        unit: "unit",
        clientLineTotal: "500000.00",
      },
      {
        id: "2",
        section: "Ground Floor",
        category: "B. REFRIGERANT PIPES",
        description: "Copper Pipe 5/8",
        quantity: "30",
        unit: "m",
        clientLineTotal: "45000.00",
      },
      {
        id: "3",
        section: "General Requirements",
        category: "General Requirements",
        description: "Mobilization",
        quantity: "1",
        unit: "lot",
        clientLineTotal: "25000.00",
      },
    ];

    const rev2 = [
      {
        id: "1b",
        section: "Ground Floor",
        category: "A. EQUIPMENT",
        description: "VRV Outdoor Unit 10HP",
        quantity: "3",
        unit: "unit",
        clientLineTotal: "750000.00",
      },
      {
        id: "3b",
        section: "General Requirements",
        category: "General Requirements",
        description: "Mobilization",
        quantity: "1",
        unit: "lot",
        clientLineTotal: "25000.00",
      },
      {
        id: "4",
        section: "Roof Deck",
        category: "D. DUCTING WORKS",
        description: "Exhaust Fan 2000CFM",
        quantity: "1",
        unit: "set",
        clientLineTotal: "85000.00",
      },
    ];

    const diff = diffRevisionLines(rev1, rev2);
    expect(diff.unchangedCount).toBe(1);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0]).toMatchObject({
      description: "VRV Outdoor Unit 10HP",
      oldQty: "2",
      newQty: "3",
      oldClientTotal: "500000.00",
      newClientTotal: "750000.00",
    });
    expect(diff.removed).toHaveLength(1);
    expect(diff.removed[0].description).toBe("Copper Pipe 5/8");
    expect(diff.added).toHaveLength(1);
    expect(diff.added[0].description).toBe("Exhaust Fan 2000CFM");
  });
});
