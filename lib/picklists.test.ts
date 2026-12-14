import { describe, expect, it } from "vitest";
import {
  BUILDING_SECTORS,
  HVAC_SYSTEM_TYPES,
  PAYMENT_TERMS_PH,
  PH_REGIONS,
  PROJECT_DELIVERY_SCOPES,
  findPicklistLabel,
  groupPicklistOptions,
} from "./picklists";

describe("PH HVAC picklists", () => {
  it("contains unique option values per picklist", () => {
    for (const list of [PH_REGIONS, HVAC_SYSTEM_TYPES, PROJECT_DELIVERY_SCOPES, BUILDING_SECTORS, PAYMENT_TERMS_PH]) {
      const values = list.map((opt) => opt.value);
      expect(new Set(values).size).toBe(values.length);
      expect(values.length).toBeGreaterThanOrEqual(5);
    }
  });

  it("includes Cebu (Region VII) and Metro Manila (NCR)", () => {
    expect(findPicklistLabel(PH_REGIONS, "NCR")).toContain("Metro Manila");
    expect(findPicklistLabel(PH_REGIONS, "REGION_VII")).toContain("Cebu");
  });

  it("falls back cleanly when value is empty or custom", () => {
    expect(findPicklistLabel(HVAC_SYSTEM_TYPES, null)).toBe("—");
    expect(findPicklistLabel(HVAC_SYSTEM_TYPES, "CUSTOM_SYS")).toBe("CUSTOM_SYS");
  });

  it("groups PH regions by island group", () => {
    const grouped = groupPicklistOptions(PH_REGIONS);
    expect(Object.keys(grouped)).toEqual(["Luzon", "Visayas", "Mindanao", "Other"]);
    expect(grouped.Visayas.some((r) => r.value === "REGION_VII")).toBe(true);
  });
});
