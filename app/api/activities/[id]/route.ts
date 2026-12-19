import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { activityUpdateSchema } from "@/lib/validations/activity";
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
    const activity = await prisma.activity.findFirst({
      where: { id, ...branchFilter },
      include: {
        company: true,
        project: true,
        contact: true,
        opportunity: { select: { id: true, status: true, companyId: true } },
        lead: { select: { id: true, title: true, companyName: true, status: true } },
        accreditation: { select: { id: true, status: true, companyId: true } },
        performedByUser: { select: { id: true, name: true } },
        assignee: { select: { id: true, name: true } },
      },
    });
    if (!activity) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(activity);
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
    const existing = await prisma.activity.findFirst({ where: { id, ...branchFilter } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const parsed = parseOr400(activityUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (body.assigneeId) {
      const assignee = await prisma.user.findFirst({ where: { id: body.assigneeId, isActive: true }, select: { id: true } });
      if (!assignee) return NextResponse.json({ error: "Assignee not found" }, { status: 404 });
    }
    if (body.accreditationId) {
      const accreditation = await prisma.accreditation.findFirst({
        where: { id: body.accreditationId, branchId: existing.branchId, deletedAt: null },
        select: { id: true },
      });
      if (!accreditation) return NextResponse.json({ error: "Accreditation not found" }, { status: 404 });
    }

    const nextStatus = body.status;
    const completedAt =
      body.completedAt !== undefined
        ? body.completedAt
          ? new Date(body.completedAt)
          : null
        : nextStatus === "Completed" && !existing.completedAt
          ? new Date()
          : nextStatus && nextStatus !== "Completed"
            ? null
            : undefined;

    const activity = await prisma.activity.update({
      where: { id },
      data: {
        ...(body.type !== undefined && { type: body.type }),
        ...(body.category !== undefined && { category: body.category }),
        ...(body.status !== undefined && { status: body.status }),
        ...(body.date !== undefined && body.date && { date: new Date(body.date) }),
        ...(body.time !== undefined && { time: body.time || null }),
        ...(body.performedBy !== undefined && { performedBy: body.performedBy }),
        ...(body.assigneeId !== undefined && { assigneeId: body.assigneeId || null }),
        ...(body.accreditationId !== undefined && { accreditationId: body.accreditationId || null }),
        ...(body.contactPerson !== undefined && { contactPerson: body.contactPerson }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.result !== undefined && { result: body.result }),
        ...(body.nextAction !== undefined && { nextAction: body.nextAction }),
        ...(body.nextFollowUp !== undefined && { nextFollowUp: body.nextFollowUp ? new Date(body.nextFollowUp) : null }),
        ...(body.dueDate !== undefined && { dueDate: body.dueDate ? new Date(body.dueDate) : null }),
        ...(body.endDate !== undefined && { endDate: body.endDate ? new Date(body.endDate) : null }),
        ...(body.allDay !== undefined && { allDay: body.allDay }),
        ...(completedAt !== undefined && { completedAt }),
        ...(body.recurrenceRule !== undefined && { recurrenceRule: body.recurrenceRule || null }),
        ...(body.recurrenceUntil !== undefined && { recurrenceUntil: body.recurrenceUntil ? new Date(body.recurrenceUntil) : null }),
        ...(body.recurrenceInterval !== undefined && { recurrenceInterval: body.recurrenceInterval }),
        ...(body.notes !== undefined && { notes: body.notes }),
      },
    });
    await logAudit({ userId: session.id, branchId: existing.branchId, action: "UPDATE", entity: "activity", entityId: id, details: { companyId: existing.companyId, label: activity.type } });
    return NextResponse.json(activity);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating activity:", error);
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
    const existing = await prisma.activity.findFirst({ where: { id, ...branchFilter } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const { searchParams } = new URL(request.url);
    const wholeSeries = searchParams.get("series") === "true" && existing.seriesId;

    if (wholeSeries && existing.seriesId) {
      await prisma.activity.deleteMany({ where: { seriesId: existing.seriesId, branchId: existing.branchId } });
    } else {
      await prisma.activity.delete({ where: { id } });
    }
    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "DELETE",
      entity: "activity",
      entityId: id,
      details: { companyId: existing.companyId, label: existing.type, series: Boolean(wholeSeries) },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting activity:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
