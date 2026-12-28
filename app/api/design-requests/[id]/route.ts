import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { designRequestUpdateSchema } from "@/lib/validations/phase7_8";
import { conflictResponse } from "@/lib/concurrency";
import { toDateOrNull } from "@/lib/opportunities/util";
import { logAudit } from "@/lib/audit";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const canViewCost = viewer.capabilities.has("cost.view");
    const { id } = await params;

    const dr = await prisma.designRequest.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        company: { select: { id: true, name: true } },
        opportunity: { select: { id: true, status: true, type: true } },
        assignee: { select: { id: true, name: true } },
        scheduleItems: { orderBy: [{ sortOrder: "asc" }] },
      },
    });
    if (!dr) return NextResponse.json({ error: "Design request not found" }, { status: 404 });

    return NextResponse.json({
      ...dr,
      scheduleItems: dr.scheduleItems.map((it) => ({
        ...it,
        quantity: Number(it.quantity),
        estimatedUnitCost: canViewCost
          ? it.estimatedUnitCost !== null
            ? Number(it.estimatedUnitCost)
            : null
          : undefined,
      })),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching design request:", error);
    return NextResponse.json({ error: "Failed to load design request" }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
    const canViewCost = session.capabilities.has("cost.view");
    const { id } = await params;

    const existing = await prisma.designRequest.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
    });
    if (!existing) return NextResponse.json({ error: "Design request not found" }, { status: 404 });

    const parsed = parseOr400(designRequestUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const fresh = await prisma.$transaction(async (tx) => {
      if (body.version !== undefined) {
        const res = await tx.designRequest.updateMany({
          where: { id, version: body.version, deletedAt: null },
          data: {
            ...(body.title !== undefined && { title: body.title.trim() }),
            ...(body.status !== undefined && { status: body.status }),
            ...(body.priority !== undefined && { priority: body.priority }),
            ...(body.systemType !== undefined && { systemType: body.systemType?.trim() || null }),
            ...(body.drawingRef !== undefined && { drawingRef: body.drawingRef?.trim() || null }),
            ...(body.valueEngineeringNotes !== undefined && {
              valueEngineeringNotes: body.valueEngineeringNotes?.trim() || null,
            }),
            ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
            ...(body.dueDate !== undefined && {
              dueDate: body.dueDate ? toDateOrNull(body.dueDate) : null,
            }),
            ...(body.assigneeId !== undefined && { assigneeId: body.assigneeId || null }),
            version: { increment: 1 },
          },
        });
        if (res.count === 0) return null;
      } else {
        await tx.designRequest.update({
          where: { id },
          data: {
            ...(body.title !== undefined && { title: body.title.trim() }),
            ...(body.status !== undefined && { status: body.status }),
            ...(body.priority !== undefined && { priority: body.priority }),
            ...(body.systemType !== undefined && { systemType: body.systemType?.trim() || null }),
            ...(body.drawingRef !== undefined && { drawingRef: body.drawingRef?.trim() || null }),
            ...(body.valueEngineeringNotes !== undefined && {
              valueEngineeringNotes: body.valueEngineeringNotes?.trim() || null,
            }),
            ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
            ...(body.dueDate !== undefined && {
              dueDate: body.dueDate ? toDateOrNull(body.dueDate) : null,
            }),
            ...(body.assigneeId !== undefined && { assigneeId: body.assigneeId || null }),
            version: { increment: 1 },
          },
        });
      }

      if (body.scheduleItems) {
        await tx.designScheduleItem.deleteMany({ where: { designRequestId: id } });
        if (body.scheduleItems.length > 0) {
          await tx.designScheduleItem.createMany({
            data: body.scheduleItems.map((item, idx) => ({
              designRequestId: id,
              tagCode: item.tagCode.trim(),
              equipmentType: item.equipmentType?.trim() || null,
              area: item.area?.trim() || null,
              description: item.description.trim(),
              quantity: Number(item.quantity),
              unit: item.unit,
              coolingCapacityTr:
                item.coolingCapacityTr !== undefined && item.coolingCapacityTr !== null
                  ? Number(item.coolingCapacityTr)
                  : null,
              airflowCfm:
                item.airflowCfm !== undefined && item.airflowCfm !== null
                  ? Number(item.airflowCfm)
                  : null,
              powerKw:
                item.powerKw !== undefined && item.powerKw !== null ? Number(item.powerKw) : null,
              itemMasterId: item.itemMasterId || null,
              estimatedUnitCost:
                canViewCost && item.estimatedUnitCost !== undefined && item.estimatedUnitCost !== null
                  ? Number(item.estimatedUnitCost)
                  : null,
              sortOrder: idx,
            })),
          });
        }
      }

      return tx.designRequest.findUniqueOrThrow({
        where: { id },
        include: {
          company: { select: { id: true, name: true } },
          assignee: { select: { id: true, name: true } },
          scheduleItems: { orderBy: [{ sortOrder: "asc" }] },
        },
      });
    });

    if (!fresh) return conflictResponse("design_request");

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "UPDATE",
      entity: "design_request",
      entityId: id,
      details: { requestNumber: fresh.requestNumber, status: fresh.status },
    });

    return NextResponse.json(fresh);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating design request:", error);
    return NextResponse.json({ error: "Failed to update design request" }, { status: 500 });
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

    const existing = await prisma.designRequest.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
    });
    if (!existing) return NextResponse.json({ error: "Design request not found" }, { status: 404 });

    await prisma.designRequest.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "SOFT_DELETE",
      entity: "design_request",
      entityId: id,
      details: { requestNumber: existing.requestNumber },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting design request:", error);
    return NextResponse.json({ error: "Failed to delete design request" }, { status: 500 });
  }
}
