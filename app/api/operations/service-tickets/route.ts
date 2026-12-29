import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getBranchFilter, resolveBranchForParents } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { allocateDocumentNumber } from "@/lib/sequence";
import { triggerWorkflowsSafe } from "@/lib/workflow-engine";

const ticketCreateSchema = z.object({
  companyId: z.string().min(1),
  projectId: z.string().nullable().optional(),
  title: z.string().trim().min(1).max(200),
  category: z.enum(["WARRANTY", "PMS", "EMERGENCY_REPAIR", "COMMISSIONING_CALLBACK"]).default("PMS"),
  priority: z.enum(["Low", "Normal", "High", "Urgent"]).default("Normal"),
  assignedTo: z.string().trim().max(120).nullable().optional(),
  resolutionNotes: z.string().trim().max(2000).nullable().optional(),
});

const ticketUpdateSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["OPEN", "DISPATCHED", "IN_PROGRESS", "RESOLVED", "CLOSED"]),
  resolutionNotes: z.string().trim().max(2000).nullable().optional(),
});

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const rows = await prisma.serviceTicket.findMany({
      where: branchFilter,
      include: {
        company: { select: { id: true, name: true } },
        project: { select: { id: true, projectName: true } },
      },
      orderBy: [{ reportedAt: "desc" }],
      take: 200,
    });
    return NextResponse.json({ data: rows });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to load service tickets" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const parsed = parseOr400(ticketCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const [comp, proj] = await Promise.all([
      prisma.company.findFirst({
        where: { id: body.companyId, deletedAt: null },
        select: { branchId: true },
      }),
      body.projectId
        ? prisma.project.findFirst({
            where: { id: body.projectId, deletedAt: null },
            select: { branchId: true },
          })
        : Promise.resolve(null),
    ]);
    if (!comp) return NextResponse.json({ error: "Company not found" }, { status: 404 });
    if (body.projectId && !proj) {
      return NextResponse.json({ error: "Project not found" }, { status: 400 });
    }
    const branchId = await resolveBranchForParents(session, [comp.branchId, proj?.branchId]);

    const created = await prisma.$transaction(async (tx) => {
      const alloc = await allocateDocumentNumber("srv:SRV", tx);
      return tx.serviceTicket.create({
        data: {
          branchId,
          ticketNumber: alloc.number,
          companyId: body.companyId,
          projectId: body.projectId || null,
          title: body.title.trim(),
          category: body.category,
          priority: body.priority,
          status: "OPEN",
          assignedTo: body.assignedTo?.trim() || null,
          resolutionNotes: body.resolutionNotes?.trim() || null,
        },
        include: { company: { select: { id: true, name: true } } },
      });
    });
    await triggerWorkflowsSafe({
      branchId,
      entity: "service_ticket",
      triggerEvent: "CREATED",
      recordId: created.id,
      recordLabel: `${created.ticketNumber} - ${created.title}`,
      recordUrl: `/operations/service`,
      actorId: session.id,
      actorName: session.name,
      toStatus: created.status,
      priority: created.priority,
      companyId: created.companyId,
      projectId: created.projectId,
      assignedTo: created.assignedTo,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to create service ticket" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
    const parsed = parseOr400(ticketUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const existing = await prisma.serviceTicket.findFirst({
      where: { id: parsed.data.id, ...branchFilter },
    });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const isResolved = parsed.data.status === "RESOLVED" || parsed.data.status === "CLOSED";
    const updated = await prisma.serviceTicket.update({
      where: { id: existing.id },
      data: {
        status: parsed.data.status,
        ...(isResolved && !existing.resolvedAt && { resolvedAt: new Date() }),
        ...(parsed.data.resolutionNotes !== undefined && {
          resolutionNotes: parsed.data.resolutionNotes?.trim() || null,
        }),
      },
    });
    if (existing.status !== updated.status) {
      await triggerWorkflowsSafe({
        branchId: existing.branchId,
        entity: "service_ticket",
        triggerEvent: "STATUS_CHANGE",
        recordId: updated.id,
        recordLabel: `${updated.ticketNumber} - ${updated.title}`,
        recordUrl: `/operations/service`,
        actorId: session.id,
        actorName: session.name,
        fromStatus: existing.status,
        toStatus: updated.status,
        priority: updated.priority,
        companyId: updated.companyId,
        projectId: updated.projectId,
        assignedTo: updated.assignedTo,
      });
    }
    return NextResponse.json(updated);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to update service ticket" }, { status: 500 });
  }
}
