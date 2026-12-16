// Legacy weekly accomplishment endpoint (was: single-period inline PDF).
// Kept for back-compat: redirects to /api/reports/weekly with the current week.
import { NextResponse } from "next/server";
import { currentWeekRange } from "@/lib/dates";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");

    const { searchParams } = new URL(request.url);
    const current = currentWeekRange();
    const url = new URL("/api/reports/weekly", request.url);
    url.searchParams.set("from", searchParams.get("from") || current.from);
    url.searchParams.set("to", searchParams.get("to") || current.to);
    url.searchParams.set("format", "pdf");
    return NextResponse.redirect(url, 302);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error redirecting report:", error);
    return NextResponse.json({ error: "Failed to build report" }, { status: 500 });
  }
}
