import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter, requireBranchId } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { quotationCreateSchema } from "@/lib/validations/phase4";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { logAudit } from "@/lib/audit";
import { allocateDocumentNumber } from "@/lib/sequence";
import { buildDefaultPricingProfile, normalizeStoredProfile } from "@/lib/quotations/defaults";
import {
  projectQuotationRevisionForViewer,
  recomputeAndPersistRevision,
  type RawQuotationRevision,
} from "@/lib/quotations/project";
import { toDateOrNull } from "@/lib/opportunities/util";
import { todayPH } from "@/lib/dates";
import { formatManilaDateTime, notifyRecordUpdate } from "@/lib/notifications";
import { syncOpportunityEstimatedValueFromQuotes } from "@/lib/sales-automation";
import { triggerWorkflowsSafe } from "@/lib/workflow-engine";

export async function GET(request: Request) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const canViewCost = viewer.capabilities.has("cost.view");
    const canViewMargin = viewer.capabilities.has("margin.view");

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || "").trim();
    const status = searchParams.get("status") || "";
    const opportunityId = searchParams.get("opportunityId") || "";
    const companyId = searchParams.get("companyId") || "";
    const assigneeId = searchParams.get("assigneeId") || "";
    const overdueOnly = searchParams.get("overdue") === "1";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "50") || 50));
    const offset = (page - 1) * limit;

    const where: Prisma.QuotationWhereInput = {
      ...branchFilter,
      deletedAt: null,
      ...(status && { status }),
      ...(opportunityId && { opportunityId }),
      ...(companyId && { companyId }),
      ...(assigneeId && { assigneeId }),
      ...(overdueOnly
        ? {
            status: { in: ["DRAFT", "IN_REVIEW"] },
            dueDate: { lt: new Date() },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { quoteNumber: { contains: search, mode: Prisma.QueryMode.insensitive } },
              { title: { contains: search, mode: Prisma.QueryMode.insensitive } },
              { company: { name: { contains: search, mode: Prisma.QueryMode.insensitive } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.quotation.findMany({
        where,
        include: {
          company: { select: { id: true, name: true } },
          opportunity: { select: { id: true, status: true, company: { select: { name: true } } } },
          owner: { select: { id: true, name: true, email: true } },
          assignee: { select: { id: true, name: true, email: true } },
          assignedBy: { select: { id: true, name: true } },
          revisions: {
            orderBy: [{ revisionNumber: "desc" }],
            select: {
              id: true,
              quotationId: true,
              revisionNumber: true,
              label: true,
              isFrozen: true,
              pricingProfile: true,
              totals: true,
              netExclusive: true,
              vatAmount: true,
              discountAmount: true,
              grossInclusive: true,
              internalCost: true,
              marginAmount: true,
              engineVersion: true,
              profileHash: true,
              lintWarnings: true,
              lintErrors: true,
              createdById: true,
              createdAt: true,
              _count: { select: { lines: true } },
            },
          },
        },
        orderBy: [{ updatedAt: "desc" }],
        skip: offset,
        take: limit,
      }),
      prisma.quotation.count({ where }),
    ]);

    const data = rows.map((quote) => {
      const currentRev =
        quote.revisions.find((r) => r.revisionNumber === quote.currentRevisionNumber) ??
        quote.revisions[0] ??
        null;
      const lineCount = currentRev?._count?.lines ?? 0;

      return {
        id: quote.id,
        branchId: quote.branchId,
        quoteNumber: quote.quoteNumber,
        title: quote.title,
        status: quote.status,
        vatDisplayMode: quote.vatDisplayMode,
        validUntil: quote.validUntil,
        dueDate: quote.dueDate,
        priority: quote.priority,
        issuedAt: quote.issuedAt,
        acceptedAt: quote.acceptedAt,
        assignedAt: quote.assignedAt,
        currentRevisionNumber: quote.currentRevisionNumber,
        notes: quote.notes,
        version: quote.version,
        createdAt: quote.createdAt,
        updatedAt: quote.updatedAt,
        company: quote.company,
        opportunity: quote.opportunity,
        owner: quote.owner,
        assignee: quote.assignee,
        assignedBy: quote.assignedBy,
        revisionCount: quote.revisions.length,
        lineCount,
        currentRevision: currentRev
          ? projectQuotationRevisionForViewer(
              currentRev as unknown as RawQuotationRevision,
              { canViewCost, canViewMargin }
            )
          : null,
      };
    });

    return NextResponse.json({
      data,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching quotations:", error);
    return NextResponse.json({ error: "Failed to fetch quotations" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();
    const defaultBranchId = await requireBranchId();
    const canViewCost = session.capabilities.has("cost.view");
    const canViewMargin = session.capabilities.has("margin.view");

    const parsed = parseOr400(quotationCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    let linkedOpportunity: {
      id: string;
      branchId: string;
      companyId: string | null;
      ownerId: string | null;
      company?: { name: string } | null;
    } | null = null;

    if (body.opportunityId) {
      const opp = await prisma.opportunity.findFirst({
        where: { id: body.opportunityId, ...branchFilter, deletedAt: null },
        select: { id: true, branchId: true, companyId: true, ownerId: true, company: { select: { name: true } } },
      });
      if (!opp) {
        return NextResponse.json({ error: "Opportunity not found in your branch" }, { status: 400 });
      }
      linkedOpportunity = opp;
    }

    let branchId = linkedOpportunity?.branchId ?? defaultBranchId;
    const companyId = body.companyId || linkedOpportunity?.companyId || null;
    if (companyId) {
      const company = await prisma.company.findFirst({
        where: {
          id: companyId,
          ...(linkedOpportunity ? { branchId: linkedOpportunity.branchId } : branchFilter),
          deletedAt: null,
        },
        select: { id: true, branchId: true },
      });
      if (!company) {
        return NextResponse.json({ error: "Company not found in your branch" }, { status: 400 });
      }
      if (!linkedOpportunity) {
        branchId = company.branchId;
      }
    }

    if (body.assigneeId) {
      const assigneeUser = await prisma.user.findFirst({
        where: { id: body.assigneeId, isActive: true },
        select: { id: true },
      });
      if (!assigneeUser) {
        return NextResponse.json({ error: "Selected assignee user was not found or is inactive" }, { status: 400 });
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      let templateProfile = buildDefaultPricingProfile({
        vatDisplayMode: body.vatDisplayMode,
      });
      let templateOptionGroups: Array<{
        id: string;
        name: string;
        sortOrder: number;
        isSelected: boolean;
      }> = [];
      let templateLines: Array<{
        optionGroupId: string | null;
        sortOrder: number;
        section: string;
        category: string;
        subcategory: string | null;
        area: string | null;
        description: string;
        quantity: unknown;
        unit: string;
        equipmentType: string | null;
        internalMaterialUnitCost: unknown;
        internalLaborUnitCost: unknown;
        supplier: string | null;
        leadTimeDays: number | null;
        itemMasterId: string | null;
        vendorId: string | null;
        brand: string | null;
        priceBookEntryId: string | null;
        materialMarkupBpsOverride: number | null;
        laborMarkupBpsOverride: number | null;
      }> = [];

      let effectiveBranchId = branchId;

      if (body.templateQuotationId) {
        const templateQuote = await tx.quotation.findFirst({
          where: { id: body.templateQuotationId, ...branchFilter, deletedAt: null },
          include: {
            revisions: {
              include: {
                optionGroups: { orderBy: [{ sortOrder: "asc" }] },
                lines: { orderBy: [{ sortOrder: "asc" }] },
              },
              orderBy: [{ revisionNumber: "desc" }],
            },
          },
        });
        if (!templateQuote) {
          throw new Error("TEMPLATE_NOT_FOUND");
        }
        if (!linkedOpportunity && !companyId) {
          effectiveBranchId = templateQuote.branchId;
        }
        const sourceRev =
          templateQuote.revisions.find(
            (r) => r.revisionNumber === templateQuote.currentRevisionNumber
          ) ?? templateQuote.revisions[0];
        if (sourceRev) {
          templateProfile = normalizeStoredProfile(sourceRev.pricingProfile);
          templateProfile = {
            ...templateProfile,
            quoteDate: todayPH(),
            vatDisplayMode: body.vatDisplayMode,
          };
          templateOptionGroups = sourceRev.optionGroups;
          templateLines = sourceRev.lines;
        }
      }

      const seq = await allocateDocumentNumber("quote:CEC", tx);

      const quotation = await tx.quotation.create({
        data: {
          branchId: effectiveBranchId,
          opportunityId: linkedOpportunity?.id ?? null,
          companyId,
          ownerId: linkedOpportunity?.ownerId ?? session.id,
          assigneeId: body.assigneeId || null,
          assignedById: body.assigneeId ? session.id : null,
          assignedAt: body.assigneeId ? new Date() : null,
          dueDate: toDateOrNull(body.dueDate),
          priority: body.priority || "Normal",
          quoteNumber: seq.number,
          title: body.title.trim(),
          status: "DRAFT",
          vatDisplayMode: body.vatDisplayMode,
          validUntil: toDateOrNull(body.validUntil),
          currentRevisionNumber: 1,
          notes: body.notes?.trim() || null,
        },
      });

      const revision = await tx.quotationRevision.create({
        data: {
          quotationId: quotation.id,
          revisionNumber: 1,
          label: body.templateQuotationId ? "Cloned Rev 1" : "Initial Rev 1",
          pricingProfile: templateProfile as unknown as Prisma.InputJsonValue,
          createdById: session.id,
        },
      });

      const groupIdMap = new Map<string, string>();
      for (const og of templateOptionGroups) {
        const createdGroup = await tx.quotationOptionGroup.create({
          data: {
            revisionId: revision.id,
            name: og.name,
            sortOrder: og.sortOrder,
            isSelected: og.isSelected,
          },
        });
        groupIdMap.set(og.id, createdGroup.id);
      }

      if (templateLines.length > 0) {
        await tx.quotationLine.createMany({
          data: templateLines.map((line, index) => ({
            revisionId: revision.id,
            optionGroupId: line.optionGroupId ? groupIdMap.get(line.optionGroupId) ?? null : null,
            sortOrder: index,
            section: line.section,
            category: line.category,
            subcategory: line.subcategory,
            area: line.area,
            description: line.description,
            quantity: String(line.quantity),
            unit: line.unit,
            equipmentType: line.equipmentType,
            internalMaterialUnitCost: String(line.internalMaterialUnitCost),
            internalLaborUnitCost: String(line.internalLaborUnitCost),
            supplier: line.supplier,
            leadTimeDays: line.leadTimeDays,
            itemMasterId: line.itemMasterId,
            vendorId: line.vendorId,
            brand: line.brand,
            priceBookEntryId: line.priceBookEntryId,
            materialMarkupBpsOverride: line.materialMarkupBpsOverride,
            laborMarkupBpsOverride: line.laborMarkupBpsOverride,
          })),
        });
      }

      const recomputed = await recomputeAndPersistRevision(
        tx,
        revision.id,
        effectiveBranchId,
        templateProfile
      );

      if (linkedOpportunity) {
        await syncOpportunityEstimatedValueFromQuotes(tx, linkedOpportunity.id);
      }

      return {
        quotation,
        revision: recomputed.revision,
        findings: recomputed.findings,
        effectiveBranchId,
      };
    });

    const resolvedBranchId = created.effectiveBranchId;

    await logAudit({
      userId: session.id,
      branchId: resolvedBranchId,
      action: "CREATE",
      entity: "quotation",
      entityId: created.quotation.id,
      details: {
        quoteNumber: created.quotation.quoteNumber,
        title: created.quotation.title,
        opportunityId: created.quotation.opportunityId,
        templateQuotationId: body.templateQuotationId || null,
        label: `${created.quotation.quoteNumber} - ${created.quotation.title}`,
      },
    });

    if (linkedOpportunity?.ownerId && linkedOpportunity.ownerId !== session.id) {
      await notifyRecordUpdate({
        branchId: resolvedBranchId,
        recipientIds: [linkedOpportunity.ownerId],
        actorId: session.id,
        actorName: session.name,
        type: "quotation_created",
        recordName: linkedOpportunity.company?.name || created.quotation.title,
        changeSummary: `created Quotation ${created.quotation.quoteNumber} (${created.quotation.title}) linked to your opportunity`,
        recordUrl: `/quotations/${created.quotation.id}`,
      });
    }

    if (created.quotation.assigneeId && created.quotation.assigneeId !== session.id) {
      const dueStr = created.quotation.dueDate
        ? ` — due ${formatManilaDateTime(created.quotation.dueDate)}`
        : "";
      await notifyRecordUpdate({
        branchId: resolvedBranchId,
        recipientIds: [created.quotation.assigneeId],
        includeBranchAdminsFallback: false,
        actorId: session.id,
        actorName: session.name,
        type: "QUOTATION_ASSIGNED",
        severity:
          created.quotation.priority === "Urgent" || created.quotation.priority === "High"
            ? "warning"
            : "info",
        recordName: `${created.quotation.quoteNumber} — ${created.quotation.title}`,
        changeSummary: `assigned Quotation ${created.quotation.quoteNumber} (${created.quotation.priority} priority${dueStr}) to you`,
        recordUrl: `/quotations/${created.quotation.id}`,
        dueAt: created.quotation.dueDate,
      });
    }

    await triggerWorkflowsSafe({
      branchId: resolvedBranchId,
      entity: "quotation",
      triggerEvent: "CREATED",
      recordId: created.quotation.id,
      recordLabel: `${created.quotation.quoteNumber} - ${created.quotation.title}`,
      recordUrl: `/quotations/${created.quotation.id}`,
      actorId: session.id,
      actorName: session.name,
      toStatus: created.quotation.status,
      priority: created.quotation.priority,
      companyId: created.quotation.companyId,
      opportunityId: created.quotation.opportunityId,
      assigneeId: created.quotation.assigneeId ?? created.quotation.ownerId,
      dueDate: created.quotation.dueDate,
    });

    return NextResponse.json(
      {
        ...created.quotation,
        activeRevision: projectQuotationRevisionForViewer(
          created.revision as unknown as RawQuotationRevision,
          { canViewCost, canViewMargin }
        ),
        findings: created.findings,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "TEMPLATE_NOT_FOUND") {
      return NextResponse.json({ error: "Template quotation not found in your branch" }, { status: 404 });
    }
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating quotation:", error);
    return NextResponse.json({ error: "Failed to create quotation" }, { status: 500 });
  }
}
