import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { invoiceUpdateSchema } from "@/lib/validations/phase6";
import { conflictResponse } from "@/lib/concurrency";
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

    const inv = await prisma.invoice.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        project: { select: { id: true, projectName: true } },
        company: { select: { id: true, name: true, tin: true } },
        milestone: { select: { id: true, name: true } },
        collections: { orderBy: [{ collectedDate: "desc" }] },
        withholdingRecords: { orderBy: [{ createdAt: "desc" }] },
      },
    });
    if (!inv) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    return NextResponse.json({
      ...inv,
      subtotalNet: Number(inv.subtotalNet),
      vatAmount: Number(inv.vatAmount),
      grossAmount: Number(inv.grossAmount),
      cwtExpected: Number(inv.cwtExpected),
      amountCollected: Number(inv.amountCollected),
      cwtCollected: Number(inv.cwtCollected),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching invoice:", error);
    return NextResponse.json({ error: "Failed to fetch invoice" }, { status: 500 });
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

    const existing = await prisma.invoice.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
    });
    if (!existing) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    const parsed = parseOr400(invoiceUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (
      (body.eInvoiceStatus === "SUBMITTED" || body.eInvoiceStatus === "ACCEPTED") &&
      existing.eInvoiceStatus === "NOT_APPLICABLE"
    ) {
      const bp = await prisma.branchProfile.findUnique({
        where: { branchId: existing.branchId },
        select: { eInvoicingEnabled: true },
      });
      if (!bp?.eInvoicingEnabled) {
        return NextResponse.json(
          { error: "BIR e-Invoicing is disabled for this branch in Company & Approvals Setup." },
          { status: 409 }
        );
      }
    }

    const now = new Date();
    const updateData = {
      ...(body.status !== undefined && { status: body.status }),
      ...(body.dueDate !== undefined && { dueDate: body.dueDate ? toDateOrNull(body.dueDate) : null }),
      ...(body.cwtExpected !== undefined && {
        cwtExpected: body.cwtExpected === null ? 0 : Number(body.cwtExpected),
      }),
      ...(body.eInvoiceStatus !== undefined && {
        eInvoiceStatus: body.eInvoiceStatus,
        ...(body.eInvoiceStatus === "SUBMITTED" || body.eInvoiceStatus === "ACCEPTED"
          ? { eInvoiceTransmittedAt: now }
          : {}),
      }),
      ...(body.eInvoiceRef !== undefined && { eInvoiceRef: body.eInvoiceRef?.trim() || null }),
      ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
      version: { increment: 1 },
    };

    const fresh = await prisma.$transaction(async (tx) => {
      if (body.version !== undefined) {
        const res = await tx.invoice.updateMany({
          where: { id, version: body.version, deletedAt: null },
          data: updateData,
        });
        if (res.count === 0) return null;
      } else {
        await tx.invoice.update({ where: { id }, data: updateData });
      }

      if (body.status === "VOID" && existing.status !== "VOID" && existing.milestoneId) {
        const otherActive = await tx.invoice.count({
          where: {
            milestoneId: existing.milestoneId,
            id: { not: id },
            deletedAt: null,
            status: { not: "VOID" },
          },
        });
        if (otherActive === 0) {
          await tx.billingMilestone.update({
            where: { id: existing.milestoneId },
            data: { status: "PENDING" },
          });
        }
      }

      return tx.invoice.findUniqueOrThrow({ where: { id } });
    });

    if (!fresh) return conflictResponse("invoice");

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "UPDATE",
      entity: "invoice",
      entityId: id,
      details: {
        invoiceNumber: fresh.invoiceNumber,
        status: fresh.status,
        eInvoiceStatus: fresh.eInvoiceStatus,
      },
    });

    return NextResponse.json({
      ...fresh,
      subtotalNet: Number(fresh.subtotalNet),
      vatAmount: Number(fresh.vatAmount),
      grossAmount: Number(fresh.grossAmount),
      cwtExpected: Number(fresh.cwtExpected),
      amountCollected: Number(fresh.amountCollected),
      cwtCollected: Number(fresh.cwtCollected),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating invoice:", error);
    return NextResponse.json({ error: "Failed to update invoice" }, { status: 500 });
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

    const existing = await prisma.invoice.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: { _count: { select: { collections: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }
    if (existing._count.collections > 0 || Number(existing.amountCollected) > 0) {
      return NextResponse.json(
        { error: "Cannot delete an invoice with recorded collections. Void it instead." },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.invoice.update({
        where: { id },
        data: { deletedAt: new Date(), status: "VOID", version: { increment: 1 } },
      });
      if (existing.milestoneId) {
        const otherActive = await tx.invoice.count({
          where: {
            milestoneId: existing.milestoneId,
            id: { not: id },
            deletedAt: null,
            status: { not: "VOID" },
          },
        });
        if (otherActive === 0) {
          await tx.billingMilestone.update({
            where: { id: existing.milestoneId },
            data: { status: "PENDING" },
          });
        }
      }
    });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "SOFT_DELETE",
      entity: "invoice",
      entityId: id,
      details: { invoiceNumber: existing.invoiceNumber },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting invoice:", error);
    return NextResponse.json({ error: "Failed to delete invoice" }, { status: 500 });
  }
}
