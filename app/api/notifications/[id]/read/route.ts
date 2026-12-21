import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const viewer = await requireRouteAccess(request, "POST");
    const { id } = await params;

    const existing = await prisma.notification.findFirst({
      where: { id, recipientId: viewer.id },
      select: { id: true, readAt: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Notification not found" }, { status: 404 });
    }

    const readAt = existing.readAt ?? new Date();
    if (!existing.readAt) {
      await prisma.notification.update({
        where: { id },
        data: { readAt },
      });
    }

    return NextResponse.json({ ok: true, id, readAt });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error marking notification read:", error);
    return NextResponse.json({ error: "Failed to mark notification read" }, { status: 500 });
  }
}
