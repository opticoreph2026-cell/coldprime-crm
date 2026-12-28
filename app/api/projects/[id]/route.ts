import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { projectUpdateSchema } from "@/lib/validations/project";
import { conflictResponse } from "@/lib/concurrency";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { notifyRecordUpdate } from "@/lib/notifications";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const { id } = await params;
    const project = await prisma.project.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        company: true,
        contact: true,
        opportunity: { select: { id: true, status: true, type: true } },
        quotation: { select: { id: true, quoteNumber: true, title: true, status: true } },
        activities: {
          orderBy: { date: "desc" },
          include: {
            performedByUser: { select: { id: true, name: true } },
            assignee: { select: { id: true, name: true } },
          },
        },
        documents: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(project);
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
    const existing = await prisma.project.findFirst({ where: { id, ...branchFilter, deletedAt: null }, include: { company: { select: { name: true } } } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const parsed = parseOr400(projectUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (body.contactId) {
      const contact = await prisma.contact.findFirst({
        where: { id: body.contactId, ...branchFilter, deletedAt: null },
        select: { id: true },
      });
      if (!contact) return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    }

    const updateData = {
      ...(body.projectName !== undefined && { projectName: body.projectName.trim() }),
      ...(body.projectLocation !== undefined && { projectLocation: body.projectLocation?.trim() || null }),
      ...(body.projectType !== undefined && { projectType: body.projectType?.trim() || null }),
      ...(body.status !== undefined && { status: body.status }),
      ...(body.contactId !== undefined && { contactId: body.contactId || null }),
      ...(body.assignedTo !== undefined && { assignedTo: body.assignedTo?.trim() || null }),
      ...(body.quotationDate !== undefined && { quotationDate: body.quotationDate ? new Date(body.quotationDate) : null }),
      ...(body.startDate !== undefined && { startDate: body.startDate ? new Date(body.startDate) : null }),
      ...(body.targetCompletion !== undefined && { targetCompletion: body.targetCompletion ? new Date(body.targetCompletion) : null }),
      ...(body.actualCompletion !== undefined && { actualCompletion: body.actualCompletion ? new Date(body.actualCompletion) : null }),
      ...(body.installationStatus !== undefined && { installationStatus: body.installationStatus }),
      ...(body.testingStatus !== undefined && { testingStatus: body.testingStatus }),
      ...(body.commissioningStatus !== undefined && { commissioningStatus: body.commissioningStatus }),
      ...(body.remarks !== undefined && { remarks: body.remarks?.trim() || null }),
      version: { increment: 1 },
    };

    if (body.version !== undefined) {
      const updated = await prisma.project.updateMany({
        where: { id, version: body.version, deletedAt: null },
        data: updateData,
      });
      if (updated.count === 0) return conflictResponse("project");
    } else {
      await prisma.project.update({ where: { id }, data: updateData });
    }

    const project = await prisma.project.findUniqueOrThrow({ where: { id } });

    const projectLabel = project.projectName;
    const auditBase = { userId: session.id, branchId: existing.branchId, entity: "project" as const, entityId: id, details: { companyId: existing.companyId, companyName: existing.company?.name || null, label: projectLabel, version: project.version } };
    await logAudit({ ...auditBase, action: "UPDATE" });
    if (body.status !== undefined && body.status !== existing.status) {
      await logAudit({ ...auditBase, action: "STATUS_CHANGE", details: { ...auditBase.details, from: existing.status, to: project.status } });
      await notifyRecordUpdate({
        branchId: existing.branchId,
        actorId: session.id,
        actorName: session.name,
        type: "PROJECT_STATUS",
        severity: "info",
        recordName: projectLabel,
        changeSummary: `Project status updated from "${existing.status}" to "${project.status}"`,
        recordUrl: `/projects/${id}`,
      });
    }
    return NextResponse.json(project);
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
    const existing = await prisma.project.findFirst({ where: { id, ...branchFilter, deletedAt: null }, include: { company: { select: { name: true } } } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    await prisma.project.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await logAudit({ userId: session.id, branchId: existing.branchId, action: "SOFT_DELETE", entity: "project", entityId: id, details: { companyId: existing.companyId, companyName: existing.company?.name || null, label: existing.projectName } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting project:", error);
    return NextResponse.json({ error: "Failed to delete project" }, { status: 500 });
  }
}
