import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { milestoneUpdateSchema } from "@/lib/validations/phase6";
import { toDateOrNull } from "@/lib/opportunities/util";
import { logAudit } from "@/lib/audit";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const existing = await prisma.billingMilestone.findFirst({
      where: { id, ...branchFilter },
    });
    if (!existing) {
      return NextResponse.json({ error: "Milestone not found" }, { status: 404 });
    }

    const parsed = parseOr400(milestoneUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const updated = await prisma.billingMilestone.update({
      where: { id },
      data: {
        ...(body.name !== undefined && { name: body.name.trim() }),
        ...(body.percentage !== undefined && {
          percentage: body.percentage === null ? null : Number(body.percentage),
        }),
        ...(body.amount !== undefined && { amount: Number(body.amount) }),
        ...(body.dueDate !== undefined && { dueDate: body.dueDate ? toDateOrNull(body.dueDate) : null }),
        ...(body.status !== undefined && { status: body.status }),
        ...(body.sortOrder !== undefined && { sortOrder: body.sortOrder }),
        ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
      },
    });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "UPDATE",
      entity: "billing_milestone",
      entityId: id,
      details: { name: updated.name, status: updated.status, amount: Number(updated.amount) },
    });

    return NextResponse.json({
      ...updated,
      percentage: updated.percentage !== null ? Number(updated.percentage) : null,
      amount: Number(updated.amount),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating billing milestone:", error);
    return NextResponse.json({ error: "Failed to update billing milestone" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "DELETE");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const existing = await prisma.billingMilestone.findFirst({
      where: { id, ...branchFilter },
    });
    if (!existing) {
      return NextResponse.json({ error: "Milestone not found" }, { status: 404 });
    }

    const activeInvoices = await prisma.invoice.count({
      where: { milestoneId: id, deletedAt: null },
    });
    if (activeInvoices > 0) {
      return NextResponse.json(
        { error: "Cannot delete a milestone linked to active invoices." },
        { status: 409 }
      );
    }

    await prisma.billingMilestone.delete({ where: { id } });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "DELETE",
      entity: "billing_milestone",
      entityId: id,
      details: { name: existing.name },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting billing milestone:", error);
    return NextResponse.json({ error: "Failed to delete billing milestone" }, { status: 500 });
  }
}
