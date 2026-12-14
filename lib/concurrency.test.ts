import { describe, expect, it } from "vitest";
import { conflictResponse, hasVersionConflict } from "./concurrency";

describe("optimistic concurrency helpers", () => {
  it("ignores version check when expectedVersion is undefined", () => {
    expect(hasVersionConflict(undefined, 3)).toBe(false);
  });

  it("allows update when expectedVersion matches currentVersion", () => {
    expect(hasVersionConflict(3, 3)).toBe(false);
  });

  it("flags conflict when expectedVersion is stale", () => {
    expect(hasVersionConflict(2, 3)).toBe(true);
  });

  it("returns 409 JSON response with CONFLICT code", async () => {
    const res = conflictResponse("company");
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe("CONFLICT");
  });
});
