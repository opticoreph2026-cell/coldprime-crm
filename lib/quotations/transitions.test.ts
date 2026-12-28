import { describe, expect, it } from "vitest";
import {
  canTransitionQuotationStatus,
  describeQuotationTransitionRule,
  getAllowedQuotationTransitions,
} from "./transitions";

describe("Quotation status lifecycle transitions", () => {
  it("allows forward flow DRAFT -> IN_REVIEW -> ISSUED -> ACCEPTED", () => {
    expect(canTransitionQuotationStatus("DRAFT", "IN_REVIEW")).toBe(true);
    expect(canTransitionQuotationStatus("DRAFT", "ISSUED")).toBe(true);
    expect(canTransitionQuotationStatus("IN_REVIEW", "ISSUED")).toBe(true);
    expect(canTransitionQuotationStatus("ISSUED", "ACCEPTED")).toBe(true);
  });

  it("blocks jumping directly from DRAFT to ACCEPTED", () => {
    expect(canTransitionQuotationStatus("DRAFT", "ACCEPTED")).toBe(false);
    expect(describeQuotationTransitionRule("DRAFT", "ACCEPTED")).toContain("Issued");
  });

  it("blocks jumping directly from CANCELLED or SUPERSEDED to ISSUED or ACCEPTED", () => {
    expect(canTransitionQuotationStatus("CANCELLED", "ISSUED")).toBe(false);
    expect(canTransitionQuotationStatus("CANCELLED", "ACCEPTED")).toBe(false);
    expect(canTransitionQuotationStatus("SUPERSEDED", "ACCEPTED")).toBe(false);
    expect(getAllowedQuotationTransitions("CANCELLED")).toEqual(["CANCELLED", "DRAFT"]);
    expect(getAllowedQuotationTransitions("SUPERSEDED")).toEqual(["SUPERSEDED", "DRAFT"]);
  });
});
