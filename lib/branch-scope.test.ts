import { describe, expect, it } from "vitest";
import { effectiveBranchIdForUser, sessionActiveBranchIdForUser } from "./branch-scope";

describe("branch scope helpers", () => {
  it("prefers the selected active branch", () => {
    expect(effectiveBranchIdForUser({ activeBranchId: "manila", branchId: "cebu" })).toBe("manila");
  });

  it("falls back to the home branch in All Branches mode", () => {
    expect(effectiveBranchIdForUser({ activeBranchId: null, branchId: "cebu" })).toBe("cebu");
  });

  it("returns null when no branch is assigned", () => {
    expect(effectiveBranchIdForUser({ activeBranchId: null, branchId: null })).toBeNull();
  });

  it("keeps a live null activeBranchId instead of JWT home-branch fallback", () => {
    expect(sessionActiveBranchIdForUser({ activeBranchId: null }, "cebu")).toBeNull();
  });

  it("uses the live selected branch when present", () => {
    expect(sessionActiveBranchIdForUser({ activeBranchId: "manila" }, "cebu")).toBe("manila");
  });

  it("falls back to token only when no live user row exists", () => {
    expect(sessionActiveBranchIdForUser(null, "cebu")).toBe("cebu");
    expect(sessionActiveBranchIdForUser(undefined, undefined)).toBeNull();
  });
});
