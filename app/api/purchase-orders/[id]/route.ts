import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { purchaseOrderUpdateSchema } from "@/lib/validations/phase7_8";
import { toDateOrNull } from "@/lib/opportunities/util";
import { logAudit } from "@/lib/audit";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const po = await prisma.purchaseOrder.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        vendor: { select: { id: true, name: true } },
        project: { select: { id: true, projectName: true } },
        quotation: { select: { id: true, quoteNumber: true } },
        approvedBy: { select: { id: true, name: true } },
        lines: { orderBy: [{ sortOrder: "asc" }] },
      },
    });
    if (!po) return NextResponse.json({ error: "Purchase order not found" }, { status: 404 });
    return NextResponse.json(po);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to load purchase order" }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const existing = await prisma.purchaseOrder.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: { lines: true },
    });
    if (!existing) return NextResponse.json({ error: "Purchase order not found" }, { status: 404 });

    const parsed = parseOr400(purchaseOrderUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (body.approveDecision === "APPROVE") {
      if (session.role !== "HEAD_ADMIN" && session.role !== "BRANCH_ADMIN") {
        return NextResponse.json(
          { error: "Forbidden: Manager approval required to approve Purchase Orders." },
          { status: 403 }
        );
      }
    }

    if (
      body.status === "ISSUED" &&
      existing.approvalRequired &&
      !existing.approvedAt &&
      body.approveDecision !== "APPROVE"
    ) {
      return NextResponse.json(
        { error: "This PO exceeds the branch approval threshold and must be approved first." },
        { status: 409 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (body.receiveLines && body.receiveLines.length > 0) {
        const lineMap = new Map(existing.lines.map((l) => [l.id, l]));
        for (const rl of body.receiveLines) {
          const line = lineMap.get(rl.lineId);
          const qty = Number(rl.receiveQty);
          if (!line || qty <= 0) continue;
          const nextRec = Math.min(Number(line.qtyOrdered), Number(line.qtyReceived) + qty);
          await tx.purchaseOrderLine.update({
            where: { id: line.id },
            data: { qtyReceived: nextRec },
          });
        }
      }

      const freshLines = await tx.purchaseOrderLine.findMany({ where: { purchaseOrderId: id } });
      let nextStatus = body.status ?? existing.status;
      if (body.approveDecision === "APPROVE" && existing.status === "PENDING_APPROVAL") {
        nextStatus = "APPROVED";
      } else if (body.receiveLines && body.receiveLines.length > 0) {
        const allReceived = freshLines.every(
          (l) => Number(l.qtyReceived) >= Number(l.qtyOrdered)
        );
        const anyReceived = freshLines.some((l) => Number(l.qtyReceived) > 0);
        if (allReceived) nextStatus = "RECEIVED";
        else if (anyReceived) nextStatus = "PARTIALLY_RECEIVED";
      }

      return tx.purchaseOrder.update({
        where: { id },
        data: {
          status: nextStatus,
          ...(body.approveDecision === "APPROVE" && {
            approvedById: session.id,
            approvedAt: new Date(),
          }),
          ...(body.expectedDelivery !== undefined && {
            expectedDelivery: body.expectedDelivery ? toDateOrNull(body.expectedDelivery) : null,
          }),
          ...(body.paymentTerms !== undefined && {
            paymentTerms: body.paymentTerms?.trim() || null,
          }),
          ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
          version: { increment: 1 },
        },
        include: {
          vendor: { select: { id: true, name: true } },
          lines: true,
        },
      });
    });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "UPDATE",
      entity: "purchase_order",
      entityId: id,
      details: { poNumber: updated.poNumber, status: updated.status },
    });

    return NextResponse.json(updated);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating purchase order:", error);
    return NextResponse.json({ error: "Failed to update purchase order" }, { status: 500 });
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

    const existing = await prisma.purchaseOrder.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
    });
    if (!existing) return NextResponse.json({ error: "Purchase order not found" }, { status: 404 });

    await prisma.purchaseOrder.update({
      where: { id },
      data: { deletedAt: new Date(), status: "CANCELLED", version: { increment: 1 } },
    });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "SOFT_DELETE",
      entity: "purchase_order",
      entityId: id,
      details: { poNumber: existing.poNumber },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to delete purchase order" }, { status: 500 });
  }
}
