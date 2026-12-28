import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { logAudit } from "@/lib/audit";

const stockActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_item"),
    warehouseId: z.string().min(1),
    itemMasterId: z.string().nullable().optional(),
    sku: z.string().trim().max(80).nullable().optional(),
    name: z.string().trim().min(1).max(200),
    category: z.string().trim().max(120).nullable().optional(),
    unit: z.string().trim().min(1).max(30).default("unit"),
    onHandQty: z.union([z.number().min(0), z.string()]).default(0),
    reorderPoint: z.union([z.number().min(0), z.string()]).default(0),
  }),
  z.object({
    action: z.literal("movement"),
    inventoryItemId: z.string().min(1),
    projectId: z.string().nullable().optional(),
    movementType: z.enum(["IN", "OUT", "RESERVE", "ADJUST"]),
    quantity: z.union([z.number().positive(), z.string()]),
    referenceNo: z.string().trim().max(80).nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
  }),
]);

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const warehouseId = searchParams.get("warehouseId") || undefined;

    const items = await prisma.inventoryItem.findMany({
      where: {
        ...branchFilter,
        ...(warehouseId ? { warehouseId } : {}),
      },
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        itemMaster: { select: { id: true, sku: true, name: true } },
        movements: {
          orderBy: [{ createdAt: "desc" }],
          take: 5,
          include: { project: { select: { id: true, projectName: true } } },
        },
      },
      orderBy: [{ name: "asc" }],
      take: 300,
    });

    return NextResponse.json({
      data: items.map((it) => ({
        ...it,
        onHandQty: Number(it.onHandQty),
        reservedQty: Number(it.reservedQty),
        reorderPoint: Number(it.reorderPoint),
        availableQty: Number(it.onHandQty) - Number(it.reservedQty),
        movements: it.movements.map((m) => ({ ...m, quantity: Number(m.quantity) })),
      })),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to load inventory" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();
    const parsed = parseOr400(stockActionSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (body.action === "create_item") {
      const wh = await prisma.warehouse.findFirst({
        where: { id: body.warehouseId, ...branchFilter },
        select: { id: true, branchId: true },
      });
      if (!wh) return NextResponse.json({ error: "Warehouse not found" }, { status: 404 });

      const item = await prisma.inventoryItem.create({
        data: {
          branchId: wh.branchId,
          warehouseId: wh.id,
          itemMasterId: body.itemMasterId || null,
          sku: body.sku?.trim() || null,
          name: body.name.trim(),
          category: body.category?.trim() || null,
          unit: body.unit,
          onHandQty: Number(body.onHandQty) || 0,
          reorderPoint: Number(body.reorderPoint) || 0,
        },
      });
      await logAudit({
        userId: session.id,
        branchId: wh.branchId,
        action: "CREATE",
        entity: "inventory_item",
        entityId: item.id,
        details: { name: item.name, onHandQty: Number(item.onHandQty) },
      });
      return NextResponse.json(item, { status: 201 });
    }

    const item = await prisma.inventoryItem.findFirst({
      where: { id: body.inventoryItemId, ...branchFilter },
    });
    if (!item) return NextResponse.json({ error: "Inventory item not found" }, { status: 404 });

    const qty = Number(body.quantity);
    let nextOnHand = Number(item.onHandQty);
    let nextReserved = Number(item.reservedQty);

    if (body.movementType === "IN") nextOnHand += qty;
    else if (body.movementType === "OUT") {
      if (qty > nextOnHand) {
        return NextResponse.json({ error: "Insufficient stock on hand." }, { status: 409 });
      }
      nextOnHand -= qty;
      nextReserved = Math.max(0, nextReserved - qty);
    } else if (body.movementType === "RESERVE") {
      if (qty > nextOnHand - nextReserved) {
        return NextResponse.json({ error: "Insufficient unreserved stock." }, { status: 409 });
      }
      nextReserved += qty;
    } else if (body.movementType === "ADJUST") {
      nextOnHand = qty;
    }

    const result = await prisma.$transaction(async (tx) => {
      const mov = await tx.stockMovement.create({
        data: {
          branchId: item.branchId,
          inventoryItemId: item.id,
          projectId: body.projectId || null,
          movementType: body.movementType,
          quantity: qty,
          referenceNo: body.referenceNo?.trim() || null,
          performedById: session.id,
          notes: body.notes?.trim() || null,
        },
      });
      const updated = await tx.inventoryItem.update({
        where: { id: item.id },
        data: { onHandQty: nextOnHand, reservedQty: nextReserved },
      });
      return { mov, updated };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to record inventory action" }, { status: 500 });
  }
}
