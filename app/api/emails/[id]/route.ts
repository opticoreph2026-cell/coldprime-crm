// DELETE /api/emails/[id] - soft delete (hidden from UI, kept for audit and
// opt-out history). ?purge=true permanently removes rows that are already
// soft-deleted (admins only).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { logAudit } from "@/lib/audit";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireRouteAccess(request, "DELETE");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const purge = new URL(request.url).searchParams.get("purge") === "true";

    const log = await prisma.emailLog.findUnique({ where: { id } });
    if (!log) return NextResponse.json({ error: "Email not found" }, { status: 404 });
    if (branchFilter.branchId && log.branchId !== branchFilter.branchId) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    if (purge) {
      if (!viewer.capabilities.has("emails.purge")) {
        return NextResponse.json({ error: "Only admins can purge emails" }, { status: 403 });
      }
      if (!log.deletedAt) {
        return NextResponse.json({ error: "Delete the email first, then purge it" }, { status: 400 });
      }
      await prisma.emailLog.delete({ where: { id } });
      await logAudit({
        userId: viewer.id,
        branchId: log.branchId,
        action: "DELETE",
        entity: "email",
        entityId: id,
        details: { label: log.subject, purged: true },
      });
      return NextResponse.json({ success: true, purged: true });
    }

    await prisma.emailLog.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await logAudit({
      userId: viewer.id,
      branchId: log.branchId,
      action: "DELETE",
      entity: "email",
      entityId: id,
      details: { label: log.subject },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting email:", error);
    return NextResponse.json({ error: "Failed to delete email" }, { status: 500 });
  }
}
