import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter, resolveBranchForParents } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { designRequestCreateSchema } from "@/lib/validations/phase7_8";
import { allocateDocumentNumber } from "@/lib/sequence";
import { toDateOrNull } from "@/lib/opportunities/util";
import { logAudit } from "@/lib/audit";
import { notifyRecordUpdate } from "@/lib/notifications";

export async function GET(request: Request) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const canViewCost = viewer.capabilities.has("cost.view");

    const rows = await prisma.designRequest.findMany({
      where: { ...branchFilter, deletedAt: null },
      include: {
        company: { select: { id: true, name: true } },
        opportunity: { select: { id: true, status: true, type: true } },
        assignee: { select: { id: true, name: true } },
        scheduleItems: {
          orderBy: [{ sortOrder: "asc" }],
          include: {
            itemMaster: { select: { id: true, sku: true, name: true } },
          },
        },
      },
      orderBy: [{ updatedAt: "desc" }],
      take: 150,
    });

    return NextResponse.json({
      data: rows.map((r) => ({
        ...r,
        coolingCapacityTr: r.coolingCapacityTr !== null ? Number(r.coolingCapacityTr) : null,
        airflowCfm: r.airflowCfm !== null ? Number(r.airflowCfm) : null,
        areaSqm: r.areaSqm !== null ? Number(r.areaSqm) : null,
        scheduleItems: r.scheduleItems.map((it) => ({
          id: it.id,
          designRequestId: it.designRequestId,
          tagCode: it.tagCode,
          equipmentType: it.equipmentType,
          area: it.area,
          description: it.description,
          quantity: Number(it.quantity),
          unit: it.unit,
          coolingCapacityTr: it.coolingCapacityTr !== null ? Number(it.coolingCapacityTr) : null,
          airflowCfm: it.airflowCfm !== null ? Number(it.airflowCfm) : null,
          powerKw: it.powerKw !== null ? Number(it.powerKw) : null,
          itemMasterId: it.itemMasterId,
          itemMaster: it.itemMaster,
          ...(canViewCost
            ? { estimatedUnitCost: it.estimatedUnitCost !== null ? Number(it.estimatedUnitCost) : null }
            : {}),
        })),
      })),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error listing design requests:", error);
    return NextResponse.json({ error: "Failed to load design requests" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const canViewCost = session.capabilities.has("cost.view");

    const parsed = parseOr400(designRequestCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const [opp, comp] = await Promise.all([
      body.opportunityId
        ? prisma.opportunity.findFirst({
            where: { id: body.opportunityId, deletedAt: null },
            select: { branchId: true },
          })
        : Promise.resolve(null),
      body.companyId
        ? prisma.company.findFirst({
            where: { id: body.companyId, deletedAt: null },
            select: { branchId: true },
          })
        : Promise.resolve(null),
    ]);
    if (body.opportunityId && !opp) {
      return NextResponse.json({ error: "Opportunity not found" }, { status: 400 });
    }
    if (body.companyId && !comp) {
      return NextResponse.json({ error: "Company not found" }, { status: 400 });
    }

    const branchId = await resolveBranchForParents(session, [opp?.branchId, comp?.branchId]);

    const created = await prisma.$transaction(async (tx) => {
      const alloc = await allocateDocumentNumber("design:DES", tx);
      return tx.designRequest.create({
        data: {
          branchId,
          requestNumber: alloc.number,
          title: body.title.trim(),
          opportunityId: body.opportunityId || null,
          companyId: body.companyId || null,
          assigneeId: body.assigneeId || null,
          status: body.status,
          priority: body.priority,
          systemType: body.systemType?.trim() || null,
          coolingCapacityTr:
            body.coolingCapacityTr !== undefined && body.coolingCapacityTr !== null
              ? Number(body.coolingCapacityTr)
              : null,
          airflowCfm:
            body.airflowCfm !== undefined && body.airflowCfm !== null
              ? Number(body.airflowCfm)
              : null,
          areaSqm:
            body.areaSqm !== undefined && body.areaSqm !== null ? Number(body.areaSqm) : null,
          drawingRef: body.drawingRef?.trim() || null,
          dueDate: body.dueDate ? toDateOrNull(body.dueDate) : null,
          valueEngineeringNotes: body.valueEngineeringNotes?.trim() || null,
          notes: body.notes?.trim() || null,
          scheduleItems: {
            create: (body.scheduleItems ?? []).map((item, idx) => ({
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
          },
        },
        include: {
          company: { select: { id: true, name: true } },
          assignee: { select: { id: true, name: true } },
          scheduleItems: { orderBy: [{ sortOrder: "asc" }] },
        },
      });
    });

    if (created.assigneeId && created.assigneeId !== session.id) {
      await notifyRecordUpdate({
        branchId,
        actorId: session.id,
        actorName: session.name,
        recipientIds: [created.assigneeId],
        includeBranchAdminsFallback: false,
        type: "DESIGN_REQUEST_ASSIGNED",
        severity: created.priority === "Urgent" || created.priority === "High" ? "warning" : "info",
        recordName: `${created.requestNumber} — ${created.title}`,
        changeSummary: `assigned design request ${created.requestNumber} to you`,
        recordUrl: "/design/drawings",
        dueAt: created.dueDate,
      });
    }

    await logAudit({
      userId: session.id,
      branchId,
      action: "CREATE",
      entity: "design_request",
      entityId: created.id,
      details: { requestNumber: created.requestNumber, title: created.title },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating design request:", error);
    return NextResponse.json({ error: "Failed to create design request" }, { status: 500 });
  }
}
