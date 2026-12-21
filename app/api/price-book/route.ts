import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter, requireBranchId } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { priceBookCreateSchema } from "@/lib/validations/phase4";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { toDateOrNull } from "@/lib/opportunities/util";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const itemMasterId = searchParams.get("itemMasterId") || "";
    const vendorId = searchParams.get("vendorId") || "";
    const activeOnly = searchParams.get("active") === "true";

    const where: Prisma.PriceBookEntryWhereInput = {
      ...branchFilter,
      ...(itemMasterId && { itemMasterId }),
      ...(vendorId && { vendorId }),
      ...(activeOnly && { isActive: true }),
      ...(search
        ? {
            OR: [
              { brand: { contains: search, mode: Prisma.QueryMode.insensitive } },
              { equipmentType: { contains: search, mode: Prisma.QueryMode.insensitive } },
              { itemMaster: { name: { contains: search, mode: Prisma.QueryMode.insensitive } } },
              { vendor: { name: { contains: search, mode: Prisma.QueryMode.insensitive } } },
            ],
          }
        : {}),
    };

    const entries = await prisma.priceBookEntry.findMany({
      where,
      include: {
        itemMaster: { select: { id: true, name: true, sku: true, unit: true, category: true } },
        vendor: { select: { id: true, name: true } },
      },
      orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
      take: 200,
    });

    return NextResponse.json({ data: entries });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching price book entries:", error);
    return NextResponse.json({ error: "Failed to fetch price book entries" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchId = await requireBranchId();

    const parsed = parseOr400(priceBookCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const item = await prisma.itemMaster.findFirst({
      where: { id: body.itemMasterId, branchId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!item) {
      return NextResponse.json({ error: "Item Master record not found in your branch" }, { status: 400 });
    }

    if (body.vendorId) {
      const vendor = await prisma.vendor.findFirst({
        where: { id: body.vendorId, branchId },
        select: { id: true },
      });
      if (!vendor) {
        return NextResponse.json({ error: "Vendor not found in your branch" }, { status: 400 });
      }
    }

    const netUnitPrice = Number(body.netUnitPrice);
    if (!Number.isFinite(netUnitPrice) || netUnitPrice < 0) {
      return NextResponse.json({ error: "Net unit price must be a non-negative number" }, { status: 400 });
    }

    const entry = await prisma.priceBookEntry.create({
      data: {
        branchId,
        itemMasterId: body.itemMasterId,
        vendorId: body.vendorId || null,
        brand: body.brand?.trim() || null,
        equipmentType: body.equipmentType?.trim() || null,
        netUnitPrice,
        currency: body.currency || "PHP",
        vendorDiscountBps: body.vendorDiscountBps ?? null,
        clientDiscountBps: body.clientDiscountBps ?? null,
        effectiveFrom: toDateOrNull(body.effectiveFrom),
        effectiveTo: toDateOrNull(body.effectiveTo),
        isActive: body.isActive ?? true,
        notes: body.notes?.trim() || null,
      },
      include: {
        itemMaster: { select: { id: true, name: true, sku: true, unit: true, category: true } },
        vendor: { select: { id: true, name: true } },
      },
    });

    await logAudit({
      userId: session.id,
      branchId,
      action: "CREATE",
      entity: "price_book_entry",
      entityId: entry.id,
      details: { itemMasterId: entry.itemMasterId, itemName: item.name, netUnitPrice },
    });

    return NextResponse.json(entry, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating price book entry:", error);
    return NextResponse.json({ error: "Failed to create price book entry" }, { status: 500 });
  }
}
