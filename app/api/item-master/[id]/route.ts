import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { conflictResponse } from "@/lib/concurrency";
import { parseOr400, readJson } from "@/lib/validations";
import { itemMasterUpdateSchema } from "@/lib/validations/phase4";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { toNumberOrNull } from "@/lib/opportunities/util";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const canViewCost = viewer.capabilities.has("cost.view");
    const { id } = await params;

    const item = await prisma.itemMaster.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        priceBookEntries: canViewCost
          ? {
              include: { vendor: { select: { id: true, name: true } } },
              orderBy: [{ createdAt: "desc" }],
            }
          : false,
      },
    });
    if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });

    if (!canViewCost) {
      const clean = { ...item } as Record<string, unknown>;
      delete clean.defaultMaterialCost;
      delete clean.defaultLaborCost;
      return NextResponse.json(clean);
    }
    return NextResponse.json(item);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching item:", error);
    return NextResponse.json({ error: "Failed to fetch item" }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
    const canViewCost = session.capabilities.has("cost.view");
    const { id } = await params;

    const existing = await prisma.itemMaster.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
    });
    if (!existing) return NextResponse.json({ error: "Item not found" }, { status: 404 });

    const parsed = parseOr400(itemMasterUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (!canViewCost && (body.defaultMaterialCost !== undefined || body.defaultLaborCost !== undefined)) {
      return NextResponse.json({ error: "Forbidden: cost.view capability required for cost fields" }, { status: 403 });
    }

    const updateData = {
      ...(body.sku !== undefined && { sku: body.sku?.trim() || null }),
      ...(body.name !== undefined && { name: body.name.trim() }),
      ...(body.category !== undefined && { category: body.category?.trim() || null }),
      ...(body.subcategory !== undefined && { subcategory: body.subcategory?.trim() || null }),
      ...(body.brand !== undefined && { brand: body.brand?.trim() || null }),
      ...(body.model !== undefined && { model: body.model?.trim() || null }),
      ...(body.unit !== undefined && { unit: body.unit?.trim() || null }),
      ...(body.equipmentType !== undefined && { equipmentType: body.equipmentType?.trim() || null }),
      ...(canViewCost && body.defaultMaterialCost !== undefined && {
        defaultMaterialCost: toNumberOrNull(body.defaultMaterialCost),
      }),
      ...(canViewCost && body.defaultLaborCost !== undefined && {
        defaultLaborCost: toNumberOrNull(body.defaultLaborCost),
      }),
      ...(body.defaultLeadTimeDays !== undefined && { defaultLeadTimeDays: body.defaultLeadTimeDays }),
      ...(body.isActive !== undefined && { isActive: body.isActive }),
      ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
      version: { increment: 1 },
    };

    if (body.version !== undefined) {
      const updated = await prisma.itemMaster.updateMany({
        where: { id, version: body.version, deletedAt: null },
        data: updateData,
      });
      if (updated.count === 0) return conflictResponse("item_master");
    } else {
      await prisma.itemMaster.update({ where: { id }, data: updateData });
    }

    const item = await prisma.itemMaster.findUniqueOrThrow({ where: { id } });
    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "UPDATE",
      entity: "item_master",
      entityId: id,
      details: { name: item.name, version: item.version },
    });

    if (!canViewCost) {
      const clean = { ...item } as Record<string, unknown>;
      delete clean.defaultMaterialCost;
      delete clean.defaultLaborCost;
      return NextResponse.json(clean);
    }
    return NextResponse.json(item);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating item:", error);
    return NextResponse.json({ error: "Failed to update item" }, { status: 500 });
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

    const existing = await prisma.itemMaster.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
    });
    if (!existing) return NextResponse.json({ error: "Item not found" }, { status: 404 });

    await prisma.itemMaster.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "SOFT_DELETE",
      entity: "item_master",
      entityId: id,
      details: { name: existing.name },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting item:", error);
    return NextResponse.json({ error: "Failed to delete item" }, { status: 500 });
  }
}
