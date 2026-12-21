import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { quotationUpdateSchema } from "@/lib/validations/phase4";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { conflictResponse } from "@/lib/concurrency";
import { logAudit } from "@/lib/audit";
import { toDateOrNull } from "@/lib/opportunities/util";
import { normalizeStoredProfile, runQuotationPricing } from "@/lib/quotations/defaults";
import {
  dbLineToQuoteLine,
  loadActivePriceBookEntries,
  projectQuotationRevisionForViewer,
  recomputeAndPersistRevision,
  type RawQuotationRevision,
} from "@/lib/quotations/project";
import { diffRevisionLines } from "@/lib/quotations/diff";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const canViewCost = viewer.capabilities.has("cost.view");
    const canViewMargin = viewer.capabilities.has("margin.view");
    const { id } = await params;

    const { searchParams } = new URL(request.url);
    const revParam = searchParams.get("revision");
    const compareParam = searchParams.get("compareWith");

    const quotation = await prisma.quotation.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        company: { select: { id: true, name: true } },
        opportunity: {
          select: {
            id: true,
            status: true,
            type: true,
            company: { select: { id: true, name: true } },
          },
        },
        owner: { select: { id: true, name: true, email: true } },
        revisions: {
          orderBy: [{ revisionNumber: "desc" }],
          include: {
            createdBy: { select: { id: true, name: true } },
          },
        },
      },
    });

    if (!quotation) {
      return NextResponse.json({ error: "Quotation not found" }, { status: 404 });
    }

    const targetRevNumber = revParam
      ? parseInt(revParam, 10) || quotation.currentRevisionNumber
      : quotation.currentRevisionNumber;

    const activeRevMeta =
      quotation.revisions.find((r) => r.revisionNumber === targetRevNumber) ??
      quotation.revisions[0] ??
      null;

    let activeRevisionFull: RawQuotationRevision | null = null;
    let findings: ReturnType<typeof runQuotationPricing>["findings"] = [];

    if (activeRevMeta) {
      const fullRev = await prisma.quotationRevision.findUnique({
        where: { id: activeRevMeta.id },
        include: {
          optionGroups: { orderBy: [{ sortOrder: "asc" }] },
          lines: { orderBy: [{ sortOrder: "asc" }] },
        },
      });
      if (fullRev) {
        activeRevisionFull = fullRev as unknown as RawQuotationRevision;
        const unselectedIds = new Set(
          fullRev.optionGroups.filter((g) => !g.isSelected).map((g) => g.id)
        );
        const activeLines = fullRev.lines.filter(
          (l) => !l.optionGroupId || !unselectedIds.has(l.optionGroupId)
        );
        const priceBookEntries = await prisma.$transaction((tx) =>
          loadActivePriceBookEntries(tx, quotation.branchId)
        );
        const lintResult = runQuotationPricing({
          lines: activeLines.map((l, idx) => dbLineToQuoteLine(l, idx)),
          profile: normalizeStoredProfile(fullRev.pricingProfile),
          priceBookEntries,
        });
        findings = lintResult.findings;
      }
    }

    let diff: ReturnType<typeof diffRevisionLines> | null = null;
    if (compareParam && activeRevisionFull?.lines) {
      const compareNum = parseInt(compareParam, 10);
      const baseMeta = quotation.revisions.find((r) => r.revisionNumber === compareNum);
      if (baseMeta) {
        const baseLines = await prisma.quotationLine.findMany({
          where: { revisionId: baseMeta.id },
          orderBy: [{ sortOrder: "asc" }],
        });
        diff = diffRevisionLines(
          baseLines.map((l) => ({
            id: l.id,
            section: l.section,
            category: l.category,
            description: l.description,
            quantity: String(l.quantity),
            unit: l.unit,
            clientLineTotal: String(l.clientLineTotal),
          })),
          activeRevisionFull.lines.map((l) => ({
            id: l.id,
            section: l.section,
            category: l.category,
            description: l.description,
            quantity: String(l.quantity),
            unit: l.unit,
            clientLineTotal: String(l.clientLineTotal),
          }))
        );
      }
    }

    return NextResponse.json({
      id: quotation.id,
      branchId: quotation.branchId,
      quoteNumber: quotation.quoteNumber,
      title: quotation.title,
      status: quotation.status,
      vatDisplayMode: quotation.vatDisplayMode,
      validUntil: quotation.validUntil,
      currentRevisionNumber: quotation.currentRevisionNumber,
      notes: quotation.notes,
      version: quotation.version,
      createdAt: quotation.createdAt,
      updatedAt: quotation.updatedAt,
      company: quotation.company,
      opportunity: quotation.opportunity,
      owner: quotation.owner,
      revisions: quotation.revisions.map((rev) => ({
        ...projectQuotationRevisionForViewer(rev as unknown as RawQuotationRevision, {
          canViewCost,
          canViewMargin,
        }),
        createdBy: rev.createdBy,
      })),
      activeRevision: activeRevisionFull
        ? projectQuotationRevisionForViewer(activeRevisionFull, {
            canViewCost,
            canViewMargin,
          })
        : null,
      findings,
      diff,
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching quotation:", error);
    return NextResponse.json({ error: "Failed to fetch quotation" }, { status: 500 });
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

    const existing = await prisma.quotation.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: { revisions: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Quotation not found" }, { status: 404 });
    }

    const parsed = parseOr400(quotationUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (body.opportunityId) {
      const opp = await prisma.opportunity.findFirst({
        where: { id: body.opportunityId, branchId: existing.branchId, deletedAt: null },
        select: { id: true },
      });
      if (!opp) {
        return NextResponse.json({ error: "Opportunity not found in your branch" }, { status: 400 });
      }
    }

    if (body.companyId) {
      const comp = await prisma.company.findFirst({
        where: { id: body.companyId, branchId: existing.branchId, deletedAt: null },
        select: { id: true },
      });
      if (!comp) {
        return NextResponse.json({ error: "Company not found in your branch" }, { status: 400 });
      }
    }

    if (
      body.currentRevisionNumber !== undefined &&
      !existing.revisions.some((r) => r.revisionNumber === body.currentRevisionNumber)
    ) {
      return NextResponse.json(
        { error: `Revision ${body.currentRevisionNumber} does not exist` },
        { status: 400 }
      );
    }

    const updateData: Prisma.QuotationUpdateInput = {
      ...(body.title !== undefined && { title: body.title.trim() }),
      ...(body.status !== undefined && { status: body.status }),
      ...(body.vatDisplayMode !== undefined && { vatDisplayMode: body.vatDisplayMode }),
      ...(body.validUntil !== undefined && { validUntil: toDateOrNull(body.validUntil) }),
      ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
      ...(body.currentRevisionNumber !== undefined && {
        currentRevisionNumber: body.currentRevisionNumber,
      }),
      ...(body.opportunityId !== undefined && {
        opportunity: body.opportunityId
          ? { connect: { id: body.opportunityId } }
          : { disconnect: true },
      }),
      ...(body.companyId !== undefined && {
        company: body.companyId
          ? { connect: { id: body.companyId } }
          : { disconnect: true },
      }),
      version: { increment: 1 },
    };

    const updated = await prisma.$transaction(async (tx) => {
      if (body.version !== undefined) {
        const res = await tx.quotation.updateMany({
          where: { id, version: body.version, deletedAt: null },
          data: {
            ...(body.title !== undefined && { title: body.title.trim() }),
            ...(body.status !== undefined && { status: body.status }),
            ...(body.vatDisplayMode !== undefined && { vatDisplayMode: body.vatDisplayMode }),
            ...(body.validUntil !== undefined && { validUntil: toDateOrNull(body.validUntil) }),
            ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
            ...(body.currentRevisionNumber !== undefined && {
              currentRevisionNumber: body.currentRevisionNumber,
            }),
            ...(body.opportunityId !== undefined && {
              opportunityId: body.opportunityId || null,
            }),
            ...(body.companyId !== undefined && { companyId: body.companyId || null }),
            version: { increment: 1 },
          },
        });
        if (res.count === 0) return null;
      } else {
        await tx.quotation.update({ where: { id }, data: updateData });
      }

      if (body.vatDisplayMode !== undefined && body.vatDisplayMode !== existing.vatDisplayMode) {
        const targetRevNum = body.currentRevisionNumber ?? existing.currentRevisionNumber;
        const activeRev = existing.revisions.find((r) => r.revisionNumber === targetRevNum);
        if (activeRev && !activeRev.isFrozen) {
          const profile = normalizeStoredProfile(activeRev.pricingProfile);
          profile.vatDisplayMode = body.vatDisplayMode;
          await recomputeAndPersistRevision(tx, activeRev.id, existing.branchId, profile);
        }
      }

      return tx.quotation.findUnique({ where: { id } });
    });

    if (!updated) {
      return conflictResponse("quotation");
    }

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "UPDATE",
      entity: "quotation",
      entityId: id,
      details: {
        quoteNumber: updated.quoteNumber,
        status: updated.status,
        currentRevisionNumber: updated.currentRevisionNumber,
        label: `${updated.quoteNumber} - ${updated.title}`,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating quotation:", error);
    return NextResponse.json({ error: "Failed to update quotation" }, { status: 500 });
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

    const existing = await prisma.quotation.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
    });
    if (!existing) {
      return NextResponse.json({ error: "Quotation not found" }, { status: 404 });
    }

    await prisma.quotation.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "SOFT_DELETE",
      entity: "quotation",
      entityId: id,
      details: {
        quoteNumber: existing.quoteNumber,
        label: `${existing.quoteNumber} - ${existing.title}`,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting quotation:", error);
    return NextResponse.json({ error: "Failed to delete quotation" }, { status: 500 });
  }
}
