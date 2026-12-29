import { NextResponse } from "next/server";
import { AccessError, requireRouteAccess } from "./access-server";
import { BranchError } from "./branch";

/**
 * Map an access or branch-resolution error to a JSON response. Returns null
 * for unexpected errors so callers can keep their existing 500 handling.
 */
export function accessErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof AccessError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof BranchError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  return null;
}

/**
 * Enforce the route matrix without forcing every handler to rewrite its catch
 * block. Returns a 401/403 response to return, or null when access is allowed.
 */
export async function routeAccessResponse(request: Request): Promise<NextResponse | null> {
  try {
    await requireRouteAccess(request, request.method);
    return null;
  } catch (error) {
    const response = accessErrorResponse(error);
    if (response) return response;
    throw error;
  }
}
