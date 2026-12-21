import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function POST(request: Request) {
  try {
    const viewer = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();
    const now = new Date();

    const result = await prisma.notification.updateMany({
      where: {
        recipientId: viewer.id,
        ...branchFilter,
        readAt: null,
      },
      data: { readAt: now },
    });

    return NextResponse.json({ ok: true, updated: result.count, readAt: now });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error marking all notifications read:", error);
    return NextResponse.json({ error: "Failed to mark all notifications read" }, { status: 500 });
  }
}
