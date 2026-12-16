import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "DELETE");

    const { id } = await params;
    const existing = await prisma.savedView.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Saved view not found" }, { status: 404 });
    }

    const canDelete =
      existing.userId === session.id ||
      (existing.isShared && session.role === "HEAD_ADMIN");
    if (!canDelete) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.savedView.delete({ where: { id } });

    const auditBranchId = existing.branchId || session.activeBranchId || session.branchId;
    if (auditBranchId) {
      await logAudit({
        userId: session.id as string,
        branchId: auditBranchId,
        action: "DELETE",
        entity: "saved_view",
        entityId: id,
        details: { listKey: existing.listKey, name: existing.name },
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting saved view:", error);
    return NextResponse.json({ error: "Failed to delete saved view" }, { status: 500 });
  }
}
