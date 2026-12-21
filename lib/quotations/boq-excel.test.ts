import { describe, expect, it } from "vitest";
import { buildBoqWorkbookBuffer, parseBoqWorkbookBuffer } from "./boq-excel";
import { buildDefaultPricingProfile, runQuotationPricing } from "./defaults";
import type { QuoteLine } from "@/lib/pricing/types";

describe("Phase 4 BOQ Excel round-trip and 700-line performance gate", () => {
  it("exports and re-imports a BOQ Excel workbook accurately", async () => {
    const sampleRows = [
      {
        section: "Ground Floor",
        category: "A. EQUIPMENT",
        subcategory: "VRV Outdoor",
        area: "Deck",
        description: "Daikin VRV IV 12HP Outdoor Unit",
        quantity: "2",
        unit: "unit",
        equipmentType: "VRV",
        internalMaterialUnitCost: "120000.00",
        internalLaborUnitCost: "8500.00",
        supplier: "Daikin PH",
        leadTimeDays: 14,
        clientUnitPrice: "300000.00",
        clientLineTotal: "387200.00",
      },
      {
        section: "Ground Floor",
        category: "B. REFRIGERANT PIPES",
        description: "Hard Drawn Copper Pipe 3/4",
        quantity: "45",
        unit: "m",
        internalMaterialUnitCost: "650.00",
        internalLaborUnitCost: "180.00",
        supplier: "Copper Supply",
        leadTimeDays: 3,
        clientUnitPrice: "1263.00",
        clientLineTotal: "56835.00",
      },
    ];

    const bufferWithCost = await buildBoqWorkbookBuffer({
      quoteNumber: "CEC0758",
      title: "Hospital HVAC Retrofit",
      revisionNumber: 1,
      rows: sampleRows,
      includeCost: true,
    });

    const parsed = await parseBoqWorkbookBuffer(bufferWithCost);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({
      section: "Ground Floor",
      category: "A. EQUIPMENT",
      description: "Daikin VRV IV 12HP Outdoor Unit",
      quantity: "2",
      unit: "unit",
      equipmentType: "VRV",
      internalMaterialUnitCost: "120000",
      internalLaborUnitCost: "8500",
      leadTimeDays: 14,
    });

    const clientBuffer = await buildBoqWorkbookBuffer({
      quoteNumber: "CEC0758",
      title: "Hospital HVAC Retrofit",
      revisionNumber: 1,
      rows: sampleRows,
      includeCost: false,
    });
    const parsedNoCost = await parseBoqWorkbookBuffer(clientBuffer);
    expect(parsedNoCost.rows[0].internalMaterialUnitCost).toBe("0");
    expect(parsedNoCost.rows[0].internalLaborUnitCost).toBe("0");
  });

  it("rejects negative quantity and falls back safely on negative internal cost", async () => {
    const bufferWithNeg = await buildBoqWorkbookBuffer({
      quoteNumber: "CEC0759",
      title: "Negative Qty & Cost Test",
      revisionNumber: 1,
      rows: [
        {
          section: "Ground Floor",
          category: "A. EQUIPMENT",
          description: "Split AC Unit (Bad Qty)",
          quantity: "-5",
          unit: "unit",
          internalMaterialUnitCost: "1000.00",
          internalLaborUnitCost: "200.00",
          clientUnitPrice: "1500.00",
          clientLineTotal: "1500.00",
        },
        {
          section: "Ground Floor",
          category: "A. EQUIPMENT",
          description: "Split AC Unit (Bad Cost)",
          quantity: "2",
          unit: "unit",
          internalMaterialUnitCost: "-500.00",
          internalLaborUnitCost: "-50.00",
          clientUnitPrice: "1500.00",
          clientLineTotal: "3000.00",
        },
      ],
      includeCost: true,
    });

    const parsed = await parseBoqWorkbookBuffer(bufferWithNeg);
    expect(parsed.errors).toEqual([{ row: 3, reason: "Invalid quantity on row 3" }]);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].description).toBe("Split AC Unit (Bad Cost)");
    expect(parsed.rows[0].internalMaterialUnitCost).toBe("0");
    expect(parsed.rows[0].internalLaborUnitCost).toBe("0");
  });

  it("prices and validates a 700-line BOQ under 1.5 seconds", () => {
    const profile = buildDefaultPricingProfile();
    const lines: QuoteLine[] = Array.from({ length: 700 }, (_, i) => ({
      id: `line_${i + 1}`,
      section: i % 2 === 0 ? "Ground Floor" : "Second Floor",
      category: i % 5 === 0 ? "A. EQUIPMENT" : "B. REFRIGERANT PIPES",
      description: `HVAC Line Item #${i + 1}`,
      quantity: String((i % 10) + 1),
      unit: i % 5 === 0 ? "unit" : "m",
      equipmentType: i % 5 === 0 ? "VRV" : undefined,
      internalMaterialUnitCost: "1500.00",
      internalLaborUnitCost: "350.00",
      supplier: "Standard Supplier",
      leadTimeDays: 7,
    }));

    const start = performance.now();
    const result = runQuotationPricing({ lines, profile });
    const elapsedMs = performance.now() - start;

    expect(result.pricing.lines).toHaveLength(700);
    expect(Number(result.pricing.totals.grossInclusive)).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(1500);
  });
});
