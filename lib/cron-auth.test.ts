import { describe, expect, it } from "vitest";
import { isValidCronAuth } from "./cron-auth";

describe("isValidCronAuth", () => {
  it("accepts exact matching Bearer secret", () => {
    expect(isValidCronAuth("Bearer super-secret-123", "super-secret-123")).toBe(true);
  });

  it("rejects empty or missing secret", () => {
    expect(isValidCronAuth("Bearer ", "")).toBe(false);
    expect(isValidCronAuth("Bearer anything", undefined)).toBe(false);
  });

  it("rejects mismatched secrets or wrong lengths", () => {
    expect(isValidCronAuth("Bearer wrong", "super-secret-123")).toBe(false);
    expect(isValidCronAuth("Bearer super-secret-124", "super-secret-123")).toBe(false);
    expect(isValidCronAuth("super-secret-123", "super-secret-123")).toBe(false);
  });
});
