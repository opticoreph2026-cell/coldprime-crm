import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/branch";
import { logAudit } from "@/lib/audit";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    let session;
    try {
      session = await requireAuth();
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const existing = await prisma.savedView.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Saved view not found" }, { status: 404 });
    }

    const canDelete =
      existing.userId === session.user.id ||
      (existing.isShared && session.user.role === "HEAD_ADMIN");
    if (!canDelete) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.savedView.delete({ where: { id } });

    const auditBranchId = existing.branchId || session.user.activeBranchId || session.user.branchId;
    if (auditBranchId) {
      await logAudit({
        userId: session.user.id as string,
        branchId: auditBranchId,
        action: "DELETE",
        entity: "saved_view",
        entityId: id,
        details: { listKey: existing.listKey, name: existing.name },
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting saved view:", error);
    return NextResponse.json({ error: "Failed to delete saved view" }, { status: 500 });
  }
}
