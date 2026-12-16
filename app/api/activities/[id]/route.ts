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
      include: { company: true, project: true, contact: true },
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
    const activity = await prisma.activity.update({
      where: { id },
      data: {
        ...(body.type !== undefined && { type: body.type }),
        ...(body.date !== undefined && body.date && { date: new Date(body.date) }),
        ...(body.time !== undefined && { time: body.time || null }),
        ...(body.performedBy !== undefined && { performedBy: body.performedBy }),
        ...(body.contactPerson !== undefined && { contactPerson: body.contactPerson }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.result !== undefined && { result: body.result }),
        ...(body.nextAction !== undefined && { nextAction: body.nextAction }),
        ...(body.nextFollowUp !== undefined && { nextFollowUp: body.nextFollowUp ? new Date(body.nextFollowUp) : null }),
        ...(body.notes !== undefined && { notes: body.notes }),
      },
    });
    await logAudit({ userId: session.id, branchId: existing.branchId, action: "UPDATE", entity: "activity", entityId: id, details: { companyId: existing.companyId, label: activity.type } });
    return NextResponse.json(activity);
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
    const existing = await prisma.activity.findFirst({ where: { id, ...branchFilter } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    await prisma.activity.delete({ where: { id } });
    await logAudit({ userId: session.id, branchId: existing.branchId, action: "DELETE", entity: "activity", entityId: id, details: { companyId: existing.companyId, label: existing.type } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}