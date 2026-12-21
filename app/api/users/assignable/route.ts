import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

/**
 * Branch-scoped list of active users that can be assigned to Quotations,
 * Opportunities, or Activities. Accessible to `crm.read` holders without
 * requiring `users.manage`.
 */
export async function GET(request: Request) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const users = await prisma.user.findMany({
      where: {
        isActive: true,
        ...(branchFilter.branchId
          ? {
              OR: [
                { branchId: branchFilter.branchId },
                { role: "HEAD_ADMIN" },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        branchId: true,
        branch: { select: { id: true, name: true } },
      },
      orderBy: [{ name: "asc" }],
    });

    // Ensure non-admin callers still see HEAD_ADMIN / branch teammates cleanly
    void viewer;
    return NextResponse.json({ data: users });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching assignable users:", error);
    return NextResponse.json({ error: "Failed to fetch assignable users" }, { status: 500 });
  }
}
