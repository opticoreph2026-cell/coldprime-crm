import { NextResponse } from "next/server";

/** Standard 409 Conflict payload for optimistic concurrency failures. */
export function conflictResponse(entityLabel = "record") {
  return NextResponse.json(
    {
      error: `This ${entityLabel} was modified by another user. Refresh and try again.`,
      code: "CONFLICT",
    },
    { status: 409 }
  );
}

/**
 * Compare expected client version against live row version.
 * Returns true when the caller supplied a version and it no longer matches.
 */
export function hasVersionConflict(expectedVersion: number | undefined, currentVersion: number): boolean {
  return expectedVersion !== undefined && expectedVersion !== currentVersion;
}
