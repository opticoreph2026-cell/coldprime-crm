import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { competitorUpdateSchema } from "@/lib/validations/competitor";
import { conflictResponse } from "@/lib/concurrency";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { id } = await params;
    const competitor = await prisma.competitor.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        opportunities: {
          where: { deletedAt: null },
          select: {
            id: true,
            status: true,
            type: true,
            estimatedValue: true,
            priority: true,
            outcomeReason: true,
            company: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 50,
        },
      },
    });
    if (!competitor) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(competitor);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching competitor:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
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
    const existing = await prisma.competitor.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
    });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const parsed = parseOr400(competitorUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const updateData = {
      ...(body.name !== undefined && { name: body.name.trim() }),
      ...(body.brandsCarried !== undefined && { brandsCarried: body.brandsCarried?.trim() || null }),
      ...(body.typicalPricing !== undefined && { typicalPricing: body.typicalPricing?.trim() || null }),
      ...(body.website !== undefined && { website: body.website?.trim() || null }),
      ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
      ...(body.isActive !== undefined && { isActive: body.isActive }),
      version: { increment: 1 },
    };

    if (body.version !== undefined) {
      const updated = await prisma.competitor.updateMany({
        where: { id, version: body.version, deletedAt: null },
        data: updateData,
      });
      if (updated.count === 0) return conflictResponse("competitor");
    } else {
      await prisma.competitor.update({ where: { id }, data: updateData });
    }

    const competitor = await prisma.competitor.findUniqueOrThrow({ where: { id } });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "UPDATE",
      entity: "competitor",
      entityId: id,
      details: { label: competitor.name, name: competitor.name, version: competitor.version },
    });
    return NextResponse.json(competitor);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating competitor:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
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
    const existing = await prisma.competitor.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
    });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    await prisma.competitor.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, version: { increment: 1 } },
    });
    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "SOFT_DELETE",
      entity: "competitor",
      entityId: id,
      details: { label: existing.name, name: existing.name },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting competitor:", error);
    return NextResponse.json({ error: "Failed to delete competitor" }, { status: 500 });
  }
}
