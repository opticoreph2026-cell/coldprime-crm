import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { priceBookUpdateSchema } from "@/lib/validations/phase4";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { toDateOrNull } from "@/lib/opportunities/util";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const existing = await prisma.priceBookEntry.findFirst({
      where: { id, ...branchFilter },
    });
    if (!existing) return NextResponse.json({ error: "Price book entry not found" }, { status: 404 });

    const parsed = parseOr400(priceBookUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (body.vendorId) {
      const vendor = await prisma.vendor.findFirst({
        where: { id: body.vendorId, branchId: existing.branchId },
        select: { id: true },
      });
      if (!vendor) {
        return NextResponse.json({ error: "Vendor not found in your branch" }, { status: 400 });
      }
    }

    const updated = await prisma.priceBookEntry.update({
      where: { id },
      data: {
        ...(body.vendorId !== undefined && { vendorId: body.vendorId || null }),
        ...(body.brand !== undefined && { brand: body.brand?.trim() || null }),
        ...(body.equipmentType !== undefined && { equipmentType: body.equipmentType?.trim() || null }),
        ...(body.netUnitPrice !== undefined && { netUnitPrice: Number(body.netUnitPrice) }),
        ...(body.currency !== undefined && { currency: body.currency }),
        ...(body.vendorDiscountBps !== undefined && { vendorDiscountBps: body.vendorDiscountBps }),
        ...(body.clientDiscountBps !== undefined && { clientDiscountBps: body.clientDiscountBps }),
        ...(body.effectiveFrom !== undefined && { effectiveFrom: toDateOrNull(body.effectiveFrom) }),
        ...(body.effectiveTo !== undefined && { effectiveTo: toDateOrNull(body.effectiveTo) }),
        ...(body.isActive !== undefined && { isActive: body.isActive }),
        ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
      },
      include: {
        itemMaster: { select: { id: true, name: true, sku: true, unit: true, category: true } },
        vendor: { select: { id: true, name: true } },
      },
    });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "UPDATE",
      entity: "price_book_entry",
      entityId: id,
      details: { itemMasterId: existing.itemMasterId },
    });

    return NextResponse.json(updated);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating price book entry:", error);
    return NextResponse.json({ error: "Failed to update price book entry" }, { status: 500 });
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

    const existing = await prisma.priceBookEntry.findFirst({
      where: { id, ...branchFilter },
    });
    if (!existing) return NextResponse.json({ error: "Price book entry not found" }, { status: 404 });

    await prisma.priceBookEntry.delete({ where: { id } });
    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "DELETE",
      entity: "price_book_entry",
      entityId: id,
      details: { itemMasterId: existing.itemMasterId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting price book entry:", error);
    return NextResponse.json({ error: "Failed to delete price book entry" }, { status: 500 });
  }
}
