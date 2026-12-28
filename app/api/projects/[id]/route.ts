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
import { triggerWorkflowsSafe } from "@/lib/workflow-engine";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "GET");
    const canViewCost = session.capabilities.has("cost.view");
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

    const [milestones, invoices, purchaseOrders, tasks, openTickets] = await Promise.all([
      prisma.billingMilestone.findMany({
        where: { projectId: id },
        select: { status: true },
      }),
      prisma.invoice.findMany({
        where: { projectId: id, deletedAt: null, status: { not: "VOID" } },
        select: { grossAmount: true, amountCollected: true, cwtCollected: true },
      }),
      prisma.purchaseOrder.findMany({
        where: { projectId: id, deletedAt: null, status: { not: "CANCELLED" } },
        select: { status: true, totalAmount: true },
      }),
      prisma.projectTask.findMany({
        where: { projectId: id },
        select: { status: true, progressPct: true },
      }),
      prisma.serviceTicket.count({
        where: { projectId: id, status: { in: ["OPEN", "DISPATCHED", "IN_PROGRESS"] } },
      }),
    ]);

    const invoicedTotal = invoices.reduce((sum, i) => sum + Number(i.grossAmount), 0);
    const collectedTotal = invoices.reduce(
      (sum, i) => sum + Number(i.amountCollected) + Number(i.cwtCollected),
      0
    );
    const avgTaskProgress =
      tasks.length > 0
        ? Math.round(tasks.reduce((sum, t) => sum + Number(t.progressPct), 0) / tasks.length)
        : 0;

    return NextResponse.json({
      ...project,
      summary360: {
        milestonesTotal: milestones.length,
        milestonesInvoiced: milestones.filter((m) => m.status === "INVOICED" || m.status === "PAID").length,
        invoicedTotal,
        collectedTotal,
        openPoCount: purchaseOrders.filter((p) => p.status !== "RECEIVED").length,
        ...(canViewCost
          ? { poTotalAmount: purchaseOrders.reduce((sum, p) => sum + Number(p.totalAmount), 0) }
          : {}),
        tasksTotal: tasks.length,
        tasksCompleted: tasks.filter((t) => t.status === "COMPLETED").length,
        avgTaskProgress,
        openTicketCount: openTickets,
      },
    });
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
      await triggerWorkflowsSafe({
        branchId: existing.branchId,
        entity: "project",
        triggerEvent: "STATUS_CHANGE",
        recordId: id,
        recordLabel: projectLabel,
        recordUrl: `/projects/${id}`,
        actorId: session.id,
        actorName: session.name,
        fromStatus: existing.status,
        toStatus: project.status,
        companyId: project.companyId,
        opportunityId: project.opportunityId,
        projectId: id,
        assignedTo: project.assignedTo,
        dueDate: project.targetCompletion,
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
