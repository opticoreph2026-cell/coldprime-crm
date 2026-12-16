import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { LeadType } from "@/lib/prisma/client/client";
import { getBranchFilter } from "@/lib/branch";
import { isValidStatus } from "@/lib/status";
import { isLeadType } from "@/lib/enums";
import { parseOr400, readJson } from "@/lib/validations";
import { leadUpdateSchema } from "@/lib/validations/lead";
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
    const lead = await prisma.lead.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        company: true,
        contact: true,
      },
    });
    if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(lead);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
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
    const existing = await prisma.lead.findFirst({ where: { id, ...branchFilter, deletedAt: null }, include: { company: { select: { name: true } } } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const parsed = parseOr400(leadUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (body.type !== undefined && !isLeadType(body.type)) {
      return NextResponse.json({ error: `Invalid lead type: ${body.type}` }, { status: 400 });
    }
    if (body.status !== undefined && !(await isValidStatus(existing.branchId, "lead", body.status))) {
      return NextResponse.json({ error: `Invalid status: ${body.status}` }, { status: 400 });
    }
    if (body.companyId) {
      const company = await prisma.company.findFirst({ where: { id: body.companyId, deletedAt: null }, select: { branchId: true } });
      if (!company || company.branchId !== existing.branchId) {
        return NextResponse.json({ error: "Company not found in your branch" }, { status: 400 });
      }
    }
    if (body.contactId) {
      const contact = await prisma.contact.findFirst({ where: { id: body.contactId, deletedAt: null }, select: { branchId: true } });
      if (!contact || contact.branchId !== existing.branchId) {
        return NextResponse.json({ error: "Contact not found in your branch" }, { status: 400 });
      }
    }

    const statusChanged = body.status !== undefined && body.status !== existing.status;

    const updateData = {
      ...(body.type !== undefined && { type: body.type as LeadType }),
      ...(body.status !== undefined && { status: body.status }),
      ...(body.source !== undefined && { source: body.source?.trim() || null }),
      ...(body.industry !== undefined && { industry: body.industry?.trim() || null }),
      ...(body.priority !== undefined && { priority: body.priority }),
      ...(body.companyId !== undefined && { companyId: body.companyId || null }),
      ...(body.contactId !== undefined && { contactId: body.contactId || null }),
      ...(body.lastContactDate !== undefined && { lastContactDate: body.lastContactDate ? new Date(body.lastContactDate) : null }),
      ...(body.nextFollowUp !== undefined && { nextFollowUp: body.nextFollowUp ? new Date(body.nextFollowUp) : null }),
      ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
      ...(body.assignedTo !== undefined && { assignedTo: body.assignedTo }),
      ...(body.estimatedValue !== undefined && { estimatedValue: body.estimatedValue ? Number(body.estimatedValue) : null }),
      version: { increment: 1 },
    };

    if (body.version !== undefined) {
      const updated = await prisma.lead.updateMany({
        where: { id, version: body.version, deletedAt: null },
        data: updateData,
      });
      if (updated.count === 0) return conflictResponse("lead");
    } else {
      await prisma.lead.update({ where: { id }, data: updateData });
    }

    const lead = await prisma.lead.findUniqueOrThrow({ where: { id } });

    const leadLabel = existing.company?.name || "Lead";
    const auditBase = { userId: session.id, branchId: existing.branchId, entity: "lead" as const, entityId: id, details: { companyId: existing.companyId, companyName: existing.company?.name || null, label: leadLabel, version: lead.version } };
    await logAudit({ ...auditBase, action: "UPDATE" });
    if (statusChanged) {
      await logAudit({ ...auditBase, action: "STATUS_CHANGE", details: { ...auditBase.details, from: existing.status, to: lead.status } });
    }
    return NextResponse.json(lead);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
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
    const existing = await prisma.lead.findFirst({ where: { id, ...branchFilter, deletedAt: null }, include: { company: { select: { name: true } } } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    await prisma.lead.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await logAudit({ userId: session.id, branchId: existing.branchId, action: "SOFT_DELETE", entity: "lead", entityId: id, details: { companyId: existing.companyId, companyName: existing.company?.name || null, label: existing.company?.name || "Lead" } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting lead:", error);
    return NextResponse.json({ error: "Failed to delete lead" }, { status: 500 });
  }
}
