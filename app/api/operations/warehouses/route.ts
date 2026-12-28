import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getBranchFilter, requireBranchId } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { logAudit } from "@/lib/audit";

const warehouseSchema = z.object({
  code: z.string().trim().min(1, "Code is required").max(30),
  name: z.string().trim().min(1, "Name is required").max(120),
  location: z.string().trim().max(300).nullable().optional(),
  managerName: z.string().trim().max(120).nullable().optional(),
});

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const rows = await prisma.warehouse.findMany({
      where: { ...branchFilter, isActive: true },
      include: {
        _count: { select: { items: true } },
      },
      orderBy: [{ name: "asc" }],
    });
    return NextResponse.json({ data: rows });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to load warehouses" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchId = await requireBranchId();
    const parsed = parseOr400(warehouseSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const code = body.code.trim().toUpperCase();
    const dup = await prisma.warehouse.findFirst({
      where: { branchId, code },
      select: { id: true },
    });
    if (dup) {
      return NextResponse.json({ error: `Warehouse code "${code}" already exists.` }, { status: 409 });
    }

    const created = await prisma.warehouse.create({
      data: {
        branchId,
        code,
        name: body.name.trim(),
        location: body.location?.trim() || null,
        managerName: body.managerName?.trim() || null,
      },
    });

    await logAudit({
      userId: session.id,
      branchId,
      action: "CREATE",
      entity: "warehouse",
      entityId: created.id,
      details: { code: created.code, name: created.name },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to create warehouse" }, { status: 500 });
  }
}
