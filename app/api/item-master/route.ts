import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter, requireBranchId } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { itemMasterCreateSchema } from "@/lib/validations/phase4";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { toNumberOrNull } from "@/lib/opportunities/util";

export async function GET(request: Request) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const canViewCost = viewer.capabilities.has("cost.view");

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const category = searchParams.get("category") || "";
    const activeOnly = searchParams.get("active") === "true";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "50") || 50));
    const offset = (page - 1) * limit;

    const where: Prisma.ItemMasterWhereInput = {
      ...branchFilter,
      deletedAt: null,
      ...(category && { category }),
      ...(activeOnly && { isActive: true }),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: Prisma.QueryMode.insensitive } },
              { sku: { contains: search, mode: Prisma.QueryMode.insensitive } },
              { brand: { contains: search, mode: Prisma.QueryMode.insensitive } },
              { model: { contains: search, mode: Prisma.QueryMode.insensitive } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.itemMaster.findMany({
        where,
        include: { _count: { select: { priceBookEntries: true } } },
        orderBy: [{ name: "asc" }],
        skip: offset,
        take: limit,
      }),
      prisma.itemMaster.count({ where }),
    ]);

    const data = rows.map((row) => {
      if (canViewCost) return row;
      const clean = { ...row } as Record<string, unknown>;
      delete clean.defaultMaterialCost;
      delete clean.defaultLaborCost;
      return clean;
    });

    return NextResponse.json({
      data,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching item master:", error);
    return NextResponse.json({ error: "Failed to fetch items" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchId = await requireBranchId();
    const canViewCost = session.capabilities.has("cost.view");

    const parsed = parseOr400(itemMasterCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (
      !canViewCost &&
      ((body.defaultMaterialCost !== undefined && body.defaultMaterialCost !== null && body.defaultMaterialCost !== "") ||
        (body.defaultLaborCost !== undefined && body.defaultLaborCost !== null && body.defaultLaborCost !== ""))
    ) {
      return NextResponse.json({ error: "Forbidden: cost.view capability required for cost fields" }, { status: 403 });
    }

    const item = await prisma.itemMaster.create({
      data: {
        branchId,
        sku: body.sku?.trim() || null,
        name: body.name.trim(),
        category: body.category?.trim() || null,
        subcategory: body.subcategory?.trim() || null,
        brand: body.brand?.trim() || null,
        model: body.model?.trim() || null,
        unit: body.unit?.trim() || null,
        equipmentType: body.equipmentType?.trim() || null,
        defaultMaterialCost: canViewCost ? toNumberOrNull(body.defaultMaterialCost) : null,
        defaultLaborCost: canViewCost ? toNumberOrNull(body.defaultLaborCost) : null,
        defaultLeadTimeDays: body.defaultLeadTimeDays ?? null,
        isActive: body.isActive ?? true,
        notes: body.notes?.trim() || null,
      },
    });

    await logAudit({
      userId: session.id,
      branchId,
      action: "CREATE",
      entity: "item_master",
      entityId: item.id,
      details: { name: item.name, sku: item.sku, category: item.category },
    });

    if (!canViewCost) {
      const clean = { ...item } as Record<string, unknown>;
      delete clean.defaultMaterialCost;
      delete clean.defaultLaborCost;
      return NextResponse.json(clean, { status: 201 });
    }

    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating item:", error);
    return NextResponse.json({ error: "Failed to create item" }, { status: 500 });
  }
}
