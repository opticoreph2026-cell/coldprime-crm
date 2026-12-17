import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import {
  isLostSemantic,
  isOpenSemantic,
  isStatusSemantic,
  isTerminalSemantic,
  isWonSemantic,
  openStatusNamesFrom,
  resolveStatusSemantic,
  statusNamesWithSemantics,
  statusProbability,
  statusProbabilityLookup,
  statusSemanticLookup,
  terminalStatusNamesFrom,
  type StatusLike,
} from "./status";

const DEFS: StatusLike[] = [
  { name: "Inquiry", semantic: "open", probability: 15 },
  { name: "Verbal Yes", semantic: "won", probability: 80 },
  { name: "Walked Away", semantic: "lost", probability: 20 },
  { name: "Parked", semantic: "on_hold", probability: 25 },
  { name: "No Budget", semantic: "disqualified", probability: 40 },
  { name: "Won Deal", semantic: "converted", probability: 90 },
  { name: "Mystery", semantic: null, probability: 5 },
];

describe("status semantic helpers", () => {
  it("validates semantic literals", () => {
    expect(isStatusSemantic("open")).toBe(true);
    expect(isStatusSemantic("won")).toBe(true);
    expect(isStatusSemantic("converted")).toBe(true);
    expect(isStatusSemantic("closed")).toBe(false);
    expect(isStatusSemantic(null)).toBe(false);
    expect(isStatusSemantic(42)).toBe(false);
  });

  it("classifies terminal, won, lost and open semantics", () => {
    for (const semantic of ["won", "lost", "disqualified", "converted"] as const) {
      expect(isTerminalSemantic(semantic)).toBe(true);
      expect(isOpenSemantic(semantic)).toBe(false);
    }
    for (const semantic of ["open", "nurture", "on_hold"] as const) {
      expect(isTerminalSemantic(semantic)).toBe(false);
      expect(isOpenSemantic(semantic)).toBe(true);
    }
    expect(isWonSemantic("won")).toBe(true);
    expect(isWonSemantic("lost")).toBe(false);
    expect(isLostSemantic("lost")).toBe(true);
    expect(isLostSemantic("won")).toBe(false);
    expect(isTerminalSemantic(null)).toBe(false);
  });

  it("resolves semantics from configured definitions and defaults unknown names to open", () => {
    expect(resolveStatusSemantic("Verbal Yes", DEFS)).toBe("won");
    expect(resolveStatusSemantic("Parked", DEFS)).toBe("on_hold");
    expect(resolveStatusSemantic("Mystery", DEFS)).toBe("open");
    expect(resolveStatusSemantic("Unknown", DEFS)).toBe("open");
    expect(resolveStatusSemantic("Verbal Yes", [])).toBe("open");
  });

  it("derives probability from semantics first, then configured probability", () => {
    expect(statusProbability("Verbal Yes", DEFS)).toBe(100);
    expect(statusProbability("Won Deal", DEFS)).toBe(100);
    expect(statusProbability("Walked Away", DEFS)).toBe(0);
    expect(statusProbability("No Budget", DEFS)).toBe(0);
    expect(statusProbability("Inquiry", DEFS)).toBe(15);
    expect(statusProbability("Mystery", DEFS)).toBe(5);
    expect(statusProbability("Unknown", DEFS)).toBe(0);
  });

  it("builds semantic and probability lookup maps", () => {
    expect(statusSemanticLookup(DEFS)).toEqual({
      Inquiry: "open",
      "Verbal Yes": "won",
      "Walked Away": "lost",
      Parked: "on_hold",
      "No Budget": "disqualified",
      "Won Deal": "converted",
    });
    expect(statusProbabilityLookup(DEFS)).toMatchObject({
      Inquiry: 15,
      "Verbal Yes": 100,
      "Walked Away": 0,
      "No Budget": 0,
      Parked: 25,
    });
  });

  it("filters status names by semantic groups", () => {
    expect(statusNamesWithSemantics(DEFS, ["won", "lost"])).toEqual(["Verbal Yes", "Walked Away"]);
    expect(terminalStatusNamesFrom(DEFS)).toEqual([
      "Verbal Yes",
      "Walked Away",
      "No Budget",
      "Won Deal",
    ]);
    expect(openStatusNamesFrom(DEFS)).toEqual(["Inquiry", "Parked", "Mystery"]);
  });
});
