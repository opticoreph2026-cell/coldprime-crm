// Deterministic profile identity for quote snapshots and L-15 rate-drift checks.
// FNV-1a is used instead of a crypto hash so the pure engine has no Node-only
// import and works in any JavaScript runtime.

import type { PricingProfile } from "./types";

const FNV_OFFSET = BigInt("14695981039346656037");
const FNV_PRIME = BigInt("1099511628211");
const FNV_MASK = BigInt("18446744073709551615");

export function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "bigint") return JSON.stringify(value.toString());
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`;
}

export function hashString(value: string): string {
  let hash = FNV_OFFSET;
  for (const character of value) {
    hash ^= BigInt(character.codePointAt(0) ?? 0);
    hash = (hash * FNV_PRIME) & FNV_MASK;
  }
  return hash.toString(16).padStart(16, "0");
}

export function profileHash(profile: PricingProfile): string {
  return hashString(stableStringify(profile));
}
