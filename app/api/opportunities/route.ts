import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma, LeadType } from "@/lib/prisma/client/client";
import { getBranchFilter, resolveBranchForParents } from "@/lib/branch";
import {
  defaultStatusName,
  isStatusSemantic,
  isValidStatus,
  resolveStatusSemantic,
  statusNamesWithSemantics,
  statusProbability,
} from "@/lib/status";
import type { StatusLike } from "@/lib/status";
import { isLeadType } from "@/lib/enums";
import { parseOr400, readJson } from "@/lib/validations";
import { opportunityCreateSchema } from "@/lib/validations/opportunity";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { toNumberOrNull, toDateOrNull } from "@/lib/opportunities/util";
import { projectOpportunityWithFinancials } from "@/lib/opportunities/financials";
import { getQuoteSourcesByOpportunityIds } from "@/lib/opportunities/quote-link";
import { notifyRecordUpdate } from "@/lib/notifications";
import { triggerWorkflowsSafe } from "@/lib/workflow-engine";

export async function GET(request: Request) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const canViewCost = viewer.capabilities.has("cost.view");
    const canViewMargin = viewer.capabilities.has("margin.view");

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "";
    const type = searchParams.get("type") || "";
    const companyId = searchParams.get("companyId") || "";
    const contactId = searchParams.get("contactId") || "";
    const ownerId = searchParams.get("ownerId") || "";
    const semantic = searchParams.get("semantic") || "";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "50") || 50));
    const offset = (page - 1) * limit;

    const where: Prisma.OpportunityWhereInput = { ...branchFilter, deletedAt: null };
    if (contactId) where.contactId = contactId;
    if (companyId) where.companyId = companyId;
    if (ownerId) where.ownerId = ownerId;
    if (search) {
      where.OR = [
        { company: { name: { contains: search, mode: Prisma.QueryMode.insensitive } } },
        { notes: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { nextStep: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { source: { contains: search, mode: Prisma.QueryMode.insensitive } },
      ];
    }
    if (status) where.status = status;
    if (type && isLeadType(type)) where.type = type as LeadType;

    const definitions = await prisma.statusDefinition.findMany({
      where: { type: "opportunity", isActive: true, ...branchFilter },
      select: { branchId: true, name: true, semantic: true, probability: true },
    });
    const defsByBranch = new Map<string, StatusLike[]>();
    for (const definition of definitions) {
      const list = defsByBranch.get(definition.branchId) ?? [];
      list.push(definition);
      defsByBranch.set(definition.branchId, list);
    }

    if (semantic) {
      if (!isStatusSemantic(semantic)) {
        return NextResponse.json({ error: `Invalid semantic: ${semantic}` }, { status: 400 });
      }
      if (branchFilter.branchId) {
        const matchingStatuses = statusNamesWithSemantics(
          defsByBranch.get(branchFilter.branchId) ?? [],
          [semantic]
        );
        if (matchingStatuses.length === 0) {
          return NextResponse.json({
            data: [],
            pagination: { page, limit, total: 0, totalPages: 0 },
          });
        }
        where.status = { in: matchingStatuses };
      } else {
        const branches = await prisma.branch.findMany({ select: { id: true } });
        const clauses: Prisma.OpportunityWhereInput[] = [];
        for (const branch of branches) {
          const branchDefs = defsByBranch.get(branch.id) ?? [];
          const matchingStatuses = statusNamesWithSemantics(branchDefs, [semantic]);
          if (matchingStatuses.length > 0) {
            clauses.push({ branchId: branch.id, status: { in: matchingStatuses } });
          } else if (branchDefs.length === 0 && semantic === "open") {
            // resolveStatusSemantic defaults unknown statuses to "open".
            clauses.push({ branchId: branch.id });
          }
        }
        if (clauses.length === 0) {
          return NextResponse.json({
            data: [],
            pagination: { page, limit, total: 0, totalPages: 0 },
          });
        }
        where.AND = [
          ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
          { OR: clauses },
        ];
      }
    }

    const [rows, total] = await Promise.all([
      prisma.opportunity.findMany({
        where,
        include: {
          company: { select: { id: true, name: true, type: true } },
          contact: { select: { id: true, firstName: true, lastName: true } },
          owner: { select: { id: true, name: true } },
          competitor: { select: { id: true, name: true } },
          contactRoles: {
            include: { contact: { select: { id: true, firstName: true, lastName: true } } },
          },
          _count: { select: { activities: true, documents: true } },
        },
        orderBy: { dateAdded: "desc" },
        skip: offset,
        take: limit,
      }),
      prisma.opportunity.count({ where }),
    ]);

    const quoteSources = await getQuoteSourcesByOpportunityIds(rows.map((r) => r.id));

    const data = rows.map((row) => {
      const defs = defsByBranch.get(row.branchId) ?? [];
      const semantic = resolveStatusSemantic(row.status, defs);
      const probability = statusProbability(row.status, defs);
      return projectOpportunityWithFinancials(
        { ...row, semantic, probability },
        { canViewCost, canViewMargin },
        quoteSources.get(row.id) ?? null
      );
    });

    return NextResponse.json({
      data,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching opportunities:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const parsed = parseOr400(opportunityCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (body.type !== undefined && !isLeadType(body.type)) {
      return NextResponse.json({ error: `Invalid opportunity type: ${body.type}` }, { status: 400 });
    }

    const [company, contact] = await Promise.all([
      body.companyId
        ? prisma.company.findFirst({
            where: { id: body.companyId, deletedAt: null },
            select: { id: true, branchId: true, name: true },
          })
        : Promise.resolve(null),
      body.contactId
        ? prisma.contact.findFirst({
            where: { id: body.contactId, deletedAt: null },
            select: { id: true, branchId: true },
          })
        : Promise.resolve(null),
    ]);
    if (body.companyId && !company) {
      return NextResponse.json({ error: "Company not found" }, { status: 400 });
    }
    if (body.contactId && !contact) {
      return NextResponse.json({ error: "Contact not found" }, { status: 400 });
    }

    const branchId = await resolveBranchForParents(session, [company?.branchId, contact?.branchId]);
    const companyName = company?.name ?? null;

    const requestedStatus = body.status?.trim() || "";
    let status: string;
    if (requestedStatus) {
      if (!(await isValidStatus(branchId, "opportunity", requestedStatus))) {
        return NextResponse.json({ error: `Invalid status: ${requestedStatus}` }, { status: 400 });
      }
      status = requestedStatus;
    } else {
      status = (await defaultStatusName(branchId, "opportunity")) || "New";
    }
    let ownerName: string | null = null;
    if (body.ownerId) {
      const owner = await prisma.user.findFirst({ where: { id: body.ownerId, isActive: true }, select: { id: true, name: true } });
      if (!owner) return NextResponse.json({ error: "Owner not found" }, { status: 400 });
      ownerName = owner.name;
    }
    if (body.competitorId) {
      const competitor = await prisma.competitor.findFirst({
        where: { id: body.competitorId, branchId, deletedAt: null },
        select: { id: true },
      });
      if (!competitor) return NextResponse.json({ error: "Competitor not found in your branch" }, { status: 400 });
    }

    const canViewCost = session.capabilities.has("cost.view");
    const canViewMargin = session.capabilities.has("margin.view");

    if (!canViewCost && body.manualCogs !== undefined && body.manualCogs !== null && body.manualCogs !== "") {
      return NextResponse.json({ error: "Forbidden: cost.view capability required for COGS" }, { status: 403 });
    }

    const estimatedValue = toNumberOrNull(body.estimatedValue ?? body.legacyAmount);
    const legacyAmount = toNumberOrNull(body.legacyAmount ?? body.estimatedValue);
    const manualCogs = canViewCost ? toNumberOrNull(body.manualCogs) : null;
    const manualTax = toNumberOrNull(body.manualTax);
    const manualDiscount = toNumberOrNull(body.manualDiscount);

    const opportunity = await prisma.opportunity.create({
      data: {
        branchId,
        companyId: body.companyId || null,
        contactId: body.contactId || null,
        source: body.source?.trim() || null,
        industry: body.industry?.trim() || null,
        ...(body.type && { type: body.type as LeadType }),
        status,
        priority: body.priority || "Medium",
        estimatedValue,
        manualCogs,
        manualTax,
        manualDiscount,
        legacyAmount,
        assignedTo: body.assignedTo?.trim() || ownerName || null,
        ownerId: body.ownerId || null,
        nextStep: body.nextStep?.trim() || null,
        closeDate: toDateOrNull(body.closeDate),
        productsOfInterest: body.productsOfInterest ?? [],
        teamMembers: body.teamMembers ?? [],
        notes: body.notes?.trim() || null,
        lastContactDate: toDateOrNull(body.lastContactDate),
        nextFollowUp: toDateOrNull(body.nextFollowUp),
        competitorId: body.competitorId || null,
        bidInvitationDate: toDateOrNull(body.bidInvitationDate),
        bidDeadline: toDateOrNull(body.bidDeadline),
        preBidConferenceAt: toDateOrNull(body.preBidConferenceAt),
        siteVisitDate: toDateOrNull(body.siteVisitDate),
        bidBondRequired: body.bidBondRequired ?? false,
        bidBondAmount: toNumberOrNull(body.bidBondAmount),
        bidSubmissionStatus: body.bidSubmissionStatus?.trim() || null,
      },
    });

    const label = companyName || body.notes?.slice(0, 60) || "Opportunity";
    await logAudit({
      userId: session.id,
      branchId,
      action: "CREATE",
      entity: "opportunity",
      entityId: opportunity.id,
      details: { companyId: body.companyId || null, companyName, label, legacyAmount },
    });

    if (opportunity.ownerId && opportunity.ownerId !== session.id) {
      await notifyRecordUpdate({
        branchId,
        actorId: session.id,
        actorName: session.name,
        recipientIds: [opportunity.ownerId],
        includeBranchAdminsFallback: false,
        type: "OPPORTUNITY_ASSIGNED",
        severity: "info",
        recordName: label,
        changeSummary: `New opportunity assigned to you (${opportunity.status})`,
        recordUrl: `/opportunities/${opportunity.id}`,
      });
    }

    await triggerWorkflowsSafe({
      branchId,
      entity: "opportunity",
      triggerEvent: "CREATED",
      recordId: opportunity.id,
      recordLabel: label,
      recordUrl: `/opportunities/${opportunity.id}`,
      actorId: session.id,
      actorName: session.name,
      toStatus: opportunity.status,
      priority: opportunity.priority,
      value: opportunity.estimatedValue !== null ? Number(opportunity.estimatedValue) : null,
      companyId: opportunity.companyId,
      opportunityId: opportunity.id,
      assigneeId: opportunity.ownerId,
      assignedTo: opportunity.assignedTo,
      dueDate: opportunity.bidDeadline ?? opportunity.closeDate,
    });

    return NextResponse.json(
      projectOpportunityWithFinancials(opportunity, { canViewCost, canViewMargin }),
      { status: 201 }
    );
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating opportunity:", error);
    return NextResponse.json({ error: "Failed to create opportunity" }, { status: 500 });
  }
}
