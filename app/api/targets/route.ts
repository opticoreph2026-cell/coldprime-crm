import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getBranchFilter, requireBranchId } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { resolveStatusSemantic } from "@/lib/status";

const targetUpsertSchema = z.object({
  userId: z.string().nullable().optional(),
  periodType: z.enum(["MONTHLY", "QUARTERLY", "ANNUAL"]).default("MONTHLY"),
  periodKey: z.string().trim().min(4).max(20),
  revenueTarget: z.union([z.number().min(0), z.string().trim().min(1)]),
  collectedTarget: z.union([z.number().min(0), z.string().trim()]).optional().default(0),
  wonCountTarget: z.number().int().min(0).optional().default(0),
  notes: z.string().trim().max(500).nullable().optional(),
});

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const targets = await prisma.salesTarget.findMany({
      where: branchFilter,
      include: {
        user: { select: { id: true, name: true, email: true } },
        branch: { select: { id: true, name: true } },
      },
      orderBy: [{ periodKey: "desc" }, { userId: "asc" }],
    });

    const [opps, defs, collections] = await Promise.all([
      prisma.opportunity.findMany({
        where: { ...branchFilter, deletedAt: null },
        select: { status: true, ownerId: true, estimatedValue: true, branchId: true },
      }),
      prisma.statusDefinition.findMany({
        where: { type: "opportunity" },
        select: { branchId: true, name: true, semantic: true, probability: true },
      }),
      prisma.collectionReceipt.findMany({
        where: branchFilter,
        select: { branchId: true, amountPaid: true },
      }),
    ]);

    const wonRevenueByUser = new Map<string, number>();
    const wonCountByUser = new Map<string, number>();
    let totalWonRevenue = 0;
    let totalWonCount = 0;

    for (const o of opps) {
      const branchDefs = defs.filter((d) => d.branchId === o.branchId);
      if (resolveStatusSemantic(o.status, branchDefs) === "won") {
        const val = Number(o.estimatedValue ?? 0);
        totalWonRevenue += val;
        totalWonCount += 1;
        if (o.ownerId) {
          wonRevenueByUser.set(o.ownerId, (wonRevenueByUser.get(o.ownerId) ?? 0) + val);
          wonCountByUser.set(o.ownerId, (wonCountByUser.get(o.ownerId) ?? 0) + 1);
        }
      }
    }

    const totalCollected = collections.reduce((acc, c) => acc + Number(c.amountPaid), 0);

    return NextResponse.json({
      data: targets.map((t) => {
        const actualWon = t.userId ? wonRevenueByUser.get(t.userId) ?? 0 : totalWonRevenue;
        const actualCount = t.userId ? wonCountByUser.get(t.userId) ?? 0 : totalWonCount;
        const revTarget = Number(t.revenueTarget);
        return {
          ...t,
          revenueTarget: revTarget,
          collectedTarget: Number(t.collectedTarget),
          actualWonRevenue: actualWon,
          actualWonCount: actualCount,
          actualCollected: totalCollected,
          attainmentPct: revTarget > 0 ? Math.round((actualWon / revTarget) * 100) : 0,
        };
      }),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to load sales targets" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await requireRouteAccess(request, "POST");
    const branchId = await requireBranchId();
    const parsed = parseOr400(targetUpsertSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const uid = body.userId || null;
    const existing = await prisma.salesTarget.findFirst({
      where: {
        branchId,
        periodType: body.periodType,
        periodKey: body.periodKey,
        userId: uid,
      },
    });

    const record = existing
      ? await prisma.salesTarget.update({
          where: { id: existing.id },
          data: {
            revenueTarget: Number(body.revenueTarget),
            collectedTarget: Number(body.collectedTarget ?? 0),
            wonCountTarget: body.wonCountTarget ?? 0,
            notes: body.notes?.trim() || null,
          },
        })
      : await prisma.salesTarget.create({
          data: {
            branchId,
            userId: uid,
            periodType: body.periodType,
            periodKey: body.periodKey,
            revenueTarget: Number(body.revenueTarget),
            collectedTarget: Number(body.collectedTarget ?? 0),
            wonCountTarget: body.wonCountTarget ?? 0,
            notes: body.notes?.trim() || null,
          },
        });

    return NextResponse.json(record, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to save sales target" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    await requireRouteAccess(request, "DELETE");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id") || "";
    const existing = await prisma.salesTarget.findFirst({ where: { id, ...branchFilter } });
    if (!existing) return NextResponse.json({ error: "Target not found" }, { status: 404 });
    await prisma.salesTarget.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to delete target" }, { status: 500 });
  }
}
