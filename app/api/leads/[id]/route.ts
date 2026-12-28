import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { LeadType, Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter } from "@/lib/branch";
import { isValidStatus, resolveStatusSemantic, statusProbability } from "@/lib/status";
import type { StatusLike } from "@/lib/status";
import { isLeadType } from "@/lib/enums";
import { parseOr400, readJson } from "@/lib/validations";
import { leadUpdateSchema } from "@/lib/validations/lead";
import { conflictResponse } from "@/lib/concurrency";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { triggerWorkflowsSafe } from "@/lib/workflow-engine";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const lead = await prisma.lead.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        company: { select: { id: true, name: true, type: true, email: true, mobile1: true } },
        contact: { select: { id: true, firstName: true, lastName: true, email: true, mobile: true } },
        activities: {
          orderBy: { date: "desc" },
          take: 50,
          include: {
            performedByUser: { select: { id: true, name: true } },
            assignee: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const definitions: StatusLike[] = await prisma.statusDefinition.findMany({
      where: { branchId: lead.branchId, type: "lead", isActive: true },
      select: { name: true, semantic: true, probability: true },
    });

    let convertedOpportunity = null;
    if (lead.convertedOpportunityId) {
      convertedOpportunity = await prisma.opportunity.findFirst({
        where: { id: lead.convertedOpportunityId },
        select: { id: true, status: true, type: true, companyId: true, contactId: true },
      });
    }

    return NextResponse.json({
      ...lead,
      semantic: resolveStatusSemantic(lead.status, definitions),
      probability: statusProbability(lead.status, definitions),
      convertedOpportunity,
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching lead:", error);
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

    const existing = await prisma.lead.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
    });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    if (existing.convertedAt || existing.convertedOpportunityId) {
      const convertedOpp = existing.convertedOpportunityId
        ? await prisma.opportunity.findFirst({
            where: { id: existing.convertedOpportunityId, deletedAt: null },
            select: { id: true },
          })
        : null;
      if (convertedOpp) {
        return NextResponse.json(
          {
            error: "Cannot delete a converted lead while its converted Opportunity still exists.",
            code: "ALREADY_CONVERTED",
          },
          { status: 409 }
        );
      }
    }

    const parsed = parseOr400(leadUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (
      existing.convertedAt &&
      (body.status !== undefined ||
        body.type !== undefined ||
        body.companyId !== undefined ||
        body.contactId !== undefined)
    ) {
      return NextResponse.json(
        {
          error: "Lead is already converted; status, type, and account links cannot be changed.",
          code: "ALREADY_CONVERTED",
        },
        { status: 409 }
      );
    }

    if (body.type !== undefined && !isLeadType(body.type)) {
      return NextResponse.json({ error: `Invalid lead type: ${body.type}` }, { status: 400 });
    }
    if (body.status !== undefined && !(await isValidStatus(existing.branchId, "lead", body.status))) {
      return NextResponse.json({ error: `Invalid status: ${body.status}` }, { status: 400 });
    }
    const leadDefinitions: StatusLike[] = await prisma.statusDefinition.findMany({
      where: { branchId: existing.branchId, type: "lead", isActive: true },
      select: { name: true, semantic: true, probability: true },
    });
    const nextLeadStatus = body.status ?? existing.status;
    if (resolveStatusSemantic(nextLeadStatus, leadDefinitions) === "disqualified") {
      const nextReason =
        body.disqualificationReason !== undefined
          ? body.disqualificationReason
          : existing.disqualificationReason;
      if (!nextReason || !nextReason.trim()) {
        return NextResponse.json(
          { error: "A disqualification reason is required when marking a lead disqualified" },
          { status: 400 }
        );
      }
    }
    if (body.companyId) {
      const company = await prisma.company.findFirst({
        where: { id: body.companyId, deletedAt: null },
        select: { branchId: true },
      });
      if (!company || company.branchId !== existing.branchId) {
        return NextResponse.json({ error: "Company not found in your branch" }, { status: 400 });
      }
    }
    if (body.contactId) {
      const contact = await prisma.contact.findFirst({
        where: { id: body.contactId, deletedAt: null },
        select: { branchId: true },
      });
      if (!contact || contact.branchId !== existing.branchId) {
        return NextResponse.json({ error: "Contact not found in your branch" }, { status: 400 });
      }
    }

    const statusChanged = body.status !== undefined && body.status !== existing.status;
    const updateData: Prisma.LeadUpdateInput = {
      ...(body.companyId !== undefined && { company: body.companyId ? { connect: { id: body.companyId } } : { disconnect: true } }),
      ...(body.contactId !== undefined && { contact: body.contactId ? { connect: { id: body.contactId } } : { disconnect: true } }),
      ...(body.title !== undefined && { title: body.title?.trim() || null }),
      ...(body.companyName !== undefined && { companyName: body.companyName?.trim() || null }),
      ...(body.contactName !== undefined && { contactName: body.contactName?.trim() || null }),
      ...(body.email !== undefined && { email: body.email?.trim() || null }),
      ...(body.phone !== undefined && { phone: body.phone?.trim() || null }),
      ...(body.source !== undefined && { source: body.source?.trim() || null }),
      ...(body.type !== undefined && { type: body.type as LeadType }),
      ...(body.status !== undefined && { status: body.status }),
      ...(body.priority !== undefined && { priority: body.priority }),
      ...(body.disqualificationReason !== undefined && { disqualificationReason: body.disqualificationReason?.trim() || null }),
      ...(body.disqualificationNotes !== undefined && { disqualificationNotes: body.disqualificationNotes?.trim() || null }),
      ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
      ...(body.assignedTo !== undefined && { assignedTo: body.assignedTo?.trim() || null }),
      version: { increment: 1 },
    };

    if (body.version !== undefined) {
      const updated = await prisma.lead.updateMany({
        where: { id, version: body.version, deletedAt: null },
        data: updateData as Prisma.LeadUpdateManyMutationInput,
      });
      if (updated.count === 0) return conflictResponse("lead");
    } else {
      await prisma.lead.update({ where: { id }, data: updateData });
    }

    const lead = await prisma.lead.findUniqueOrThrow({ where: { id } });
    const label = lead.title || lead.companyName || lead.contactName || "Lead";
    const auditBase = {
      userId: session.id,
      branchId: existing.branchId,
      entity: "lead",
      entityId: id,
      details: { companyId: lead.companyId, companyName: lead.companyName, label, version: lead.version },
    };
    await logAudit({ ...auditBase, action: "UPDATE" });
    if (statusChanged) {
      await logAudit({
        ...auditBase,
        action: "STATUS_CHANGE",
        details: {
          ...auditBase.details,
          statusType: "lead",
          from: existing.status,
          to: lead.status,
        },
      });
      await triggerWorkflowsSafe({
        branchId: existing.branchId,
        entity: "lead",
        triggerEvent: "STATUS_CHANGE",
        recordId: id,
        recordLabel: label,
        recordUrl: `/leads/${id}`,
        actorId: session.id,
        actorName: session.name,
        fromStatus: existing.status,
        toStatus: lead.status,
        priority: lead.priority,
        companyId: lead.companyId,
        leadId: id,
        assignedTo: lead.assignedTo,
      });
    }
    return NextResponse.json(lead);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating lead:", error);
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

    const existing = await prisma.lead.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
    });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    if (existing.convertedAt || existing.convertedOpportunityId) {
      const convertedOpp = existing.convertedOpportunityId
        ? await prisma.opportunity.findFirst({
            where: { id: existing.convertedOpportunityId, deletedAt: null },
            select: { id: true },
          })
        : null;
      if (convertedOpp) {
        return NextResponse.json(
          {
            error: "Cannot delete a converted lead while its converted Opportunity still exists.",
            code: "ALREADY_CONVERTED",
          },
          { status: 409 }
        );
      }
    }

    await prisma.lead.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "SOFT_DELETE",
      entity: "lead",
      entityId: id,
      details: {
        companyId: existing.companyId,
        companyName: existing.companyName,
        label: existing.title || existing.companyName || existing.contactName || "Lead",
      },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting lead:", error);
    return NextResponse.json({ error: "Failed to delete lead" }, { status: 500 });
  }
}
