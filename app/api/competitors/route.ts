import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter, requireBranchId } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { competitorCreateSchema } from "@/lib/validations/competitor";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const includeInactive = searchParams.get("all") === "1";

    const where: Prisma.CompetitorWhereInput = { ...branchFilter, deletedAt: null };
    if (!includeInactive) where.isActive = true;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { brandsCarried: { contains: search, mode: Prisma.QueryMode.insensitive } },
      ];
    }

    const competitors = await prisma.competitor.findMany({
      where,
      include: { _count: { select: { opportunities: true } } },
      orderBy: { name: "asc" },
    });
    return NextResponse.json({ data: competitors });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching competitors:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchId = await requireBranchId();

    const parsed = parseOr400(competitorCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const existing = await prisma.competitor.findFirst({
      where: { branchId, name: { equals: body.name.trim(), mode: Prisma.QueryMode.insensitive } },
    });
    if (existing && !existing.deletedAt) {
      return NextResponse.json({ error: `Competitor "${existing.name}" already exists` }, { status: 409 });
    }

    const competitor = existing
      ? await prisma.competitor.update({
          where: { id: existing.id },
          data: {
            name: body.name.trim(),
            brandsCarried: body.brandsCarried?.trim() || null,
            typicalPricing: body.typicalPricing?.trim() || null,
            website: body.website?.trim() || null,
            notes: body.notes?.trim() || null,
            isActive: body.isActive ?? true,
            deletedAt: null,
            version: { increment: 1 },
          },
        })
      : await prisma.competitor.create({
          data: {
            branchId,
            name: body.name.trim(),
            brandsCarried: body.brandsCarried?.trim() || null,
            typicalPricing: body.typicalPricing?.trim() || null,
            website: body.website?.trim() || null,
            notes: body.notes?.trim() || null,
            isActive: body.isActive ?? true,
          },
        });

    await logAudit({
      userId: session.id,
      branchId,
      action: "CREATE",
      entity: "competitor",
      entityId: competitor.id,
      details: { label: competitor.name, name: competitor.name },
    });
    return NextResponse.json(competitor, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating competitor:", error);
    return NextResponse.json({ error: "Failed to create competitor" }, { status: 500 });
  }
}
