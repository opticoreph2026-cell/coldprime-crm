import { describe, expect, it } from "vitest";
import { selectPrimaryQuoteCandidate, type CandidateQuoteRecord } from "./quote-link";

function makeQuote(overrides: Partial<CandidateQuoteRecord>): CandidateQuoteRecord {
  return {
    id: overrides.id ?? "q-1",
    opportunityId: "opp-1",
    quoteNumber: overrides.quoteNumber ?? "CEC0758",
    status: overrides.status ?? "DRAFT",
    currentRevisionNumber: 1,
    updatedAt: overrides.updatedAt ?? "2026-12-27T10:00:00.000Z",
    revisions: [
      {
        id: "rev-1",
        revisionNumber: 1,
        grossInclusive: "100000.00",
        discountAmount: "0.00",
        vatAmount: "10714.29",
        internalCost: "60000.00",
      },
    ],
  };
}

describe("selectPrimaryQuoteCandidate", () => {
  it("excludes CANCELLED and SUPERSEDED quotations", () => {
    const picked = selectPrimaryQuoteCandidate([
      makeQuote({ id: "q-cancel", status: "CANCELLED", updatedAt: "2026-12-27T12:00:00.000Z" }),
      makeQuote({ id: "q-sup", status: "SUPERSEDED", updatedAt: "2026-12-27T11:00:00.000Z" }),
    ]);
    expect(picked).toBeNull();
  });

  it("prioritizes ACCEPTED > ISSUED > IN_REVIEW > DRAFT regardless of newer draft edits", () => {
    const picked = selectPrimaryQuoteCandidate([
      makeQuote({ id: "q-draft", status: "DRAFT", updatedAt: "2026-12-27T15:00:00.000Z" }),
      makeQuote({ id: "q-issued", status: "ISSUED", updatedAt: "2026-12-27T12:00:00.000Z" }),
      makeQuote({ id: "q-accepted", status: "ACCEPTED", updatedAt: "2026-12-27T08:00:00.000Z" }),
    ]);
    expect(picked?.id).toBe("q-accepted");

    const pickedWithoutAccepted = selectPrimaryQuoteCandidate([
      makeQuote({ id: "q-draft", status: "DRAFT", updatedAt: "2026-12-27T15:00:00.000Z" }),
      makeQuote({ id: "q-review", status: "IN_REVIEW", updatedAt: "2026-12-27T14:00:00.000Z" }),
      makeQuote({ id: "q-issued", status: "ISSUED", updatedAt: "2026-12-27T09:00:00.000Z" }),
    ]);
    expect(pickedWithoutAccepted?.id).toBe("q-issued");
  });
});
