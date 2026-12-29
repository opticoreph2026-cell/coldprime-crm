import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma, LeadType } from "@/lib/prisma/client/client";
import { getBranchFilter, resolveBranchForParents } from "@/lib/branch";
import { defaultStatusName, isValidStatus, resolveStatusSemantic, statusProbability } from "@/lib/status";
import type { StatusLike } from "@/lib/status";
import { isLeadType } from "@/lib/enums";
import { parseOr400, readJson } from "@/lib/validations";
import { leadCreateSchema } from "@/lib/validations/lead";
import { findCompanyDuplicates, leadCompanyMatchInput } from "@/lib/duplicates";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { triggerWorkflowsSafe } from "@/lib/workflow-engine";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "";
    const type = searchParams.get("type") || "";
    const converted = searchParams.get("converted") || "";
    const assignedTo = searchParams.get("assignedTo") || "";
    const companyId = searchParams.get("companyId") || "";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "50") || 50));
    const offset = (page - 1) * limit;

    const where: Prisma.LeadWhereInput = { ...branchFilter, deletedAt: null };
    if (companyId) where.companyId = companyId;
    if (search) {
      where.OR = [
        { title: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { companyName: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { contactName: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { email: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { phone: { contains: search } },
        { notes: { contains: search, mode: Prisma.QueryMode.insensitive } },
      ];
    }
    if (status) where.status = status;
    if (type && isLeadType(type)) where.type = type as LeadType;
    if (assignedTo) where.assignedTo = { contains: assignedTo, mode: Prisma.QueryMode.insensitive };
    if (converted === "true") where.convertedAt = { not: null };
    if (converted === "false") where.convertedAt = null;

    const [rows, total, definitions] = await Promise.all([
      prisma.lead.findMany({
        where,
        include: {
          company: { select: { id: true, name: true } },
          contact: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { dateAdded: "desc" },
        skip: offset,
        take: limit,
      }),
      prisma.lead.count({ where }),
      prisma.statusDefinition.findMany({
        where: { type: "lead", isActive: true, ...branchFilter },
        select: { branchId: true, name: true, semantic: true, probability: true },
      }),
    ]);

    const defsByBranch = new Map<string, StatusLike[]>();
    for (const definition of definitions) {
      const list = defsByBranch.get(definition.branchId) ?? [];
      list.push(definition);
      defsByBranch.set(definition.branchId, list);
    }

    const data = rows.map((row) => {
      const defs = defsByBranch.get(row.branchId) ?? [];
      return {
        ...row,
        semantic: resolveStatusSemantic(row.status, defs),
        probability: statusProbability(row.status, defs),
      };
    });

    return NextResponse.json({
      data,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching leads:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const parsed = parseOr400(leadCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (body.type !== undefined && !isLeadType(body.type)) {
      return NextResponse.json({ error: `Invalid lead type: ${body.type}` }, { status: 400 });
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
      if (!(await isValidStatus(branchId, "lead", requestedStatus))) {
        return NextResponse.json({ error: `Invalid status: ${requestedStatus}` }, { status: 400 });
      }
      status = requestedStatus;
    } else {
      status = (await defaultStatusName(branchId, "lead")) || "New";
    }

    const definitions: StatusLike[] = await prisma.statusDefinition.findMany({
      where: { branchId, type: "lead", isActive: true },
      select: { name: true, semantic: true, probability: true },
    });
    if (status && resolveStatusSemantic(status, definitions) === "disqualified") {
      if (!body.disqualificationReason || !body.disqualificationReason.trim()) {
        return NextResponse.json(
          { error: "A disqualification reason is required when marking a lead disqualified" },
          { status: 400 }
        );
      }
    }

    // Duplicate matching on intake: surface possible account matches so the
    // user can link the existing account before converting (S1/S13).
    const duplicates = body.companyId
      ? []
      : await findCompanyDuplicates(
          branchId,
          leadCompanyMatchInput({
            companyName: body.companyName,
            email: body.email,
            phone: body.phone,
            title: body.title,
          })
        );

    const lead = await prisma.lead.create({
      data: {
        branchId,
        companyId: body.companyId || null,
        contactId: body.contactId || null,
        title: body.title?.trim() || null,
        companyName: body.companyName?.trim() || companyName,
        contactName: body.contactName?.trim() || null,
        email: body.email?.trim() || null,
        phone: body.phone?.trim() || null,
        source: body.source?.trim() || null,
        ...(body.type && { type: body.type as LeadType }),
        status,
        priority: body.priority || "Medium",
        disqualificationReason: body.disqualificationReason?.trim() || null,
        disqualificationNotes: body.disqualificationNotes?.trim() || null,
        notes: body.notes?.trim() || null,
        assignedTo: body.assignedTo?.trim() || null,
      },
    });

    await logAudit({
      userId: session.id,
      branchId,
      action: "CREATE",
      entity: "lead",
      entityId: lead.id,
      details: {
        companyId: body.companyId || null,
        companyName: lead.companyName,
        label: lead.title || lead.companyName || lead.contactName || "Lead",
      },
    });

    await triggerWorkflowsSafe({
      branchId,
      entity: "lead",
      triggerEvent: "CREATED",
      recordId: lead.id,
      recordLabel: lead.title || lead.companyName || lead.contactName || "Lead",
      recordUrl: `/leads/${lead.id}`,
      actorId: session.id,
      actorName: session.name,
      toStatus: lead.status,
      priority: lead.priority,
      companyId: lead.companyId,
      leadId: lead.id,
      assignedTo: lead.assignedTo,
    });

    return NextResponse.json({ ...lead, duplicates }, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating lead:", error);
    return NextResponse.json({ error: "Failed to create lead" }, { status: 500 });
  }
}
