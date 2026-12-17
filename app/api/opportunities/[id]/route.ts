import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { LeadType, Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter } from "@/lib/branch";
import { isValidStatus, resolveStatusSemantic, statusProbability } from "@/lib/status";
import { isLeadType } from "@/lib/enums";
import { parseOr400, readJson } from "@/lib/validations";
import { opportunityUpdateSchema } from "@/lib/validations/opportunity";
import { conflictResponse } from "@/lib/concurrency";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { toNumberOrNull, toDateOrNull } from "@/lib/opportunities/util";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const opportunity = await prisma.opportunity.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        company: {
          select: {
            id: true,
            name: true,
            type: true,
            email: true,
            mobile1: true,
            landline1: true,
            industry: true,
            status: true,
            address: true,
            city: true,
            province: true,
          },
        },
        contact: {
          select: { id: true, firstName: true, lastName: true, email: true, mobile: true, position: true },
        },
        owner: { select: { id: true, name: true, email: true } },
        competitor: { select: { id: true, name: true } },
        contactRoles: {
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
          include: {
            contact: {
              select: { id: true, firstName: true, lastName: true, email: true, mobile: true, position: true },
            },
          },
        },
        documents: { orderBy: { createdAt: "desc" } },
        activities: {
          orderBy: { date: "desc" },
          take: 50,
          include: {
            performedByUser: { select: { id: true, name: true } },
            assignee: { select: { id: true, name: true } },
          },
        },
        _count: { select: { activities: true, documents: true } },
      },
    });
    if (!opportunity) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const definitions = await prisma.statusDefinition.findMany({
      where: { branchId: opportunity.branchId, type: "opportunity", isActive: true },
      select: { name: true, semantic: true, probability: true },
    });
    const semantic = resolveStatusSemantic(opportunity.status, definitions);
    const probability = statusProbability(opportunity.status, definitions);

    return NextResponse.json({ ...opportunity, semantic, probability });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching opportunity:", error);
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

    const existing = await prisma.opportunity.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: { company: { select: { name: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const parsed = parseOr400(opportunityUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const branchId = existing.branchId;

    if (body.type !== undefined && !isLeadType(body.type)) {
      return NextResponse.json({ error: `Invalid opportunity type: ${body.type}` }, { status: 400 });
    }
    if (body.status !== undefined && !(await isValidStatus(branchId, "opportunity", body.status))) {
      return NextResponse.json({ error: `Invalid status: ${body.status}` }, { status: 400 });
    }
    if (body.companyId) {
      const company = await prisma.company.findFirst({
        where: { id: body.companyId, deletedAt: null },
        select: { branchId: true },
      });
      if (!company || company.branchId !== branchId) {
        return NextResponse.json({ error: "Company not found in your branch" }, { status: 400 });
      }
    }
    if (body.contactId) {
      const contact = await prisma.contact.findFirst({
        where: { id: body.contactId, deletedAt: null },
        select: { branchId: true },
      });
      if (!contact || contact.branchId !== branchId) {
        return NextResponse.json({ error: "Contact not found in your branch" }, { status: 400 });
      }
    }
    if (body.ownerId) {
      const owner = await prisma.user.findFirst({ where: { id: body.ownerId, isActive: true }, select: { id: true } });
      if (!owner) return NextResponse.json({ error: "Owner not found" }, { status: 400 });
    }
    if (body.competitorId) {
      const competitor = await prisma.competitor.findFirst({
        where: { id: body.competitorId, branchId, deletedAt: null },
        select: { id: true },
      });
      if (!competitor) return NextResponse.json({ error: "Competitor not found in your branch" }, { status: 400 });
    }

    const estimatedValue = body.estimatedValue !== undefined ? toNumberOrNull(body.estimatedValue) : undefined;
    const legacyAmount = body.legacyAmount !== undefined ? toNumberOrNull(body.legacyAmount) : undefined;
    const statusChanged = body.status !== undefined && body.status !== existing.status;

    const updateData: Prisma.OpportunityUpdateInput = {
      ...(body.type !== undefined && { type: body.type as LeadType }),
      ...(body.status !== undefined && { status: body.status }),
      ...(body.source !== undefined && { source: body.source?.trim() || null }),
      ...(body.industry !== undefined && { industry: body.industry?.trim() || null }),
      ...(body.priority !== undefined && { priority: body.priority }),
      ...(body.companyId !== undefined && { company: body.companyId ? { connect: { id: body.companyId } } : { disconnect: true } }),
      ...(body.contactId !== undefined && { contact: body.contactId ? { connect: { id: body.contactId } } : { disconnect: true } }),
      ...(body.estimatedValue !== undefined && { estimatedValue }),
      ...(body.legacyAmount !== undefined && { legacyAmount }),
      ...(body.assignedTo !== undefined && { assignedTo: body.assignedTo?.trim() || null }),
      ...(body.ownerId !== undefined && { owner: body.ownerId ? { connect: { id: body.ownerId } } : { disconnect: true } }),
      ...(body.nextStep !== undefined && { nextStep: body.nextStep?.trim() || null }),
      ...(body.closeDate !== undefined && { closeDate: toDateOrNull(body.closeDate) }),
      ...(body.productsOfInterest !== undefined && { productsOfInterest: body.productsOfInterest ?? [] }),
      ...(body.teamMembers !== undefined && { teamMembers: body.teamMembers ?? [] }),
      ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
      ...(body.lastContactDate !== undefined && { lastContactDate: toDateOrNull(body.lastContactDate) }),
      ...(body.nextFollowUp !== undefined && { nextFollowUp: toDateOrNull(body.nextFollowUp) }),
      ...(body.competitorId !== undefined && { competitor: body.competitorId ? { connect: { id: body.competitorId } } : { disconnect: true } }),
      ...(body.bidInvitationDate !== undefined && { bidInvitationDate: toDateOrNull(body.bidInvitationDate) }),
      ...(body.bidDeadline !== undefined && { bidDeadline: toDateOrNull(body.bidDeadline) }),
      ...(body.preBidConferenceAt !== undefined && { preBidConferenceAt: toDateOrNull(body.preBidConferenceAt) }),
      ...(body.siteVisitDate !== undefined && { siteVisitDate: toDateOrNull(body.siteVisitDate) }),
      ...(body.bidBondRequired !== undefined && { bidBondRequired: body.bidBondRequired }),
      ...(body.bidBondAmount !== undefined && { bidBondAmount: toNumberOrNull(body.bidBondAmount) }),
      ...(body.bidSubmissionStatus !== undefined && { bidSubmissionStatus: body.bidSubmissionStatus?.trim() || null }),
      version: { increment: 1 },
    };

    if (body.version !== undefined) {
      const updated = await prisma.opportunity.updateMany({
        where: { id, version: body.version, deletedAt: null },
        data: updateData as Prisma.OpportunityUpdateManyMutationInput,
      });
      if (updated.count === 0) return conflictResponse("opportunity");
    } else {
      await prisma.opportunity.update({ where: { id }, data: updateData });
    }

    const opportunity = await prisma.opportunity.findUniqueOrThrow({ where: { id } });

    const label = existing.company?.name || "Opportunity";
    const auditBase = {
      userId: session.id,
      branchId,
      entity: "opportunity",
      entityId: id,
      details: {
        companyId: opportunity.companyId,
        companyName: existing.company?.name || null,
        label,
        version: opportunity.version,
      },
    };
    await logAudit({ ...auditBase, action: "UPDATE" });
    if (statusChanged) {
      await logAudit({
        ...auditBase,
        action: "STATUS_CHANGE",
        details: { ...auditBase.details, from: existing.status, to: opportunity.status },
      });
    }
    return NextResponse.json(opportunity);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating opportunity:", error);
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

    const existing = await prisma.opportunity.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: { company: { select: { name: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    await prisma.opportunity.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "SOFT_DELETE",
      entity: "opportunity",
      entityId: id,
      details: {
        companyId: existing.companyId,
        companyName: existing.company?.name || null,
        label: existing.company?.name || "Opportunity",
      },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting opportunity:", error);
    return NextResponse.json({ error: "Failed to delete opportunity" }, { status: 500 });
  }
}
