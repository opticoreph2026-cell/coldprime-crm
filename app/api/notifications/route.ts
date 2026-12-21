import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { syncDeadlineNotifications } from "@/lib/notifications";

export async function GET(request: Request) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);

    // Optional sync query flag (used on initial mount or periodic refresh)
    if (searchParams.get("sync") === "1") {
      await syncDeadlineNotifications({
        branchId: (branchFilter.branchId as string | undefined) ?? null,
      }).catch(() => 0);
    }

    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "25") || 25));

    const scopeWhere = {
      recipientId: viewer.id,
      ...branchFilter,
    };

    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: scopeWhere,
        orderBy: [{ createdAt: "desc" }],
        take: limit,
      }),
      prisma.notification.count({
        where: { ...scopeWhere, readAt: null },
      }),
    ]);

    return NextResponse.json({
      notifications,
      unreadCount,
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching notifications:", error);
    return NextResponse.json({ error: "Failed to fetch notifications" }, { status: 500 });
  }
}
