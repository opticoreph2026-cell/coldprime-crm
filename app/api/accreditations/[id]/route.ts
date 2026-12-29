import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { isAccreditationStatus } from "@/lib/enums";
import { parseOr400, readJson } from "@/lib/validations";
import { accreditationUpdateSchema } from "@/lib/validations/accreditation";
import { conflictResponse } from "@/lib/concurrency";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { notifyRecordUpdate } from "@/lib/notifications";
import { onAccreditationUpdated } from "@/lib/sales-automation";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const { id } = await params;
    const accreditation = await prisma.accreditation.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        company: {
          select: {
            id: true,
            name: true,
            type: true,
            industry: true,
            status: true,
            email: true,
          },
        },
        activities: {
          orderBy: { date: "desc" },
          take: 50,
          include: {
            performedByUser: { select: { id: true, name: true } },
            company: { select: { id: true, name: true } },
          },
        },
        documents: { orderBy: { createdAt: "desc" } },
        _count: { select: { activities: true, documents: true } },
      },
    });
    if (!accreditation) {
      return NextResponse.json({ error: "Accreditation not found" }, { status: 404 });
    }

    return NextResponse.json(accreditation);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching accreditation:", error);
    return NextResponse.json({ error: "Failed to fetch accreditation" }, { status: 500 });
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
    const parsed = parseOr400(accreditationUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const { status, submittedAt, decisionAt, notes, version } = body;

    const existing = await prisma.accreditation.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: { company: { select: { id: true, name: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    if (status !== undefined && !isAccreditationStatus(status)) {
      return NextResponse.json({ error: `Invalid accreditation status: ${status}` }, { status: 400 });
    }

    let nextSubmittedAt = existing.submittedAt;
    let nextDecisionAt = existing.decisionAt;
    if (status !== undefined && status !== existing.status) {
      const now = new Date();
      if ((status === "DOCUMENTS_SUBMITTED" || status === "UNDER_REVIEW") && !nextSubmittedAt) {
        nextSubmittedAt = now;
      }
      if (status === "ACCREDITED" || status === "REJECTED") {
        nextDecisionAt = now;
      }
      if (status === "NOT_STARTED") {
        nextSubmittedAt = null;
        nextDecisionAt = null;
      }
    }
    if (submittedAt !== undefined) {
      nextSubmittedAt = submittedAt ? new Date(submittedAt) : null;
    }
    if (decisionAt !== undefined) {
      nextDecisionAt = decisionAt ? new Date(decisionAt) : null;
    }

    const updateData: Prisma.AccreditationUpdateManyMutationInput = {
      ...(status !== undefined && { status }),
      submittedAt: nextSubmittedAt,
      decisionAt: nextDecisionAt,
      ...(notes !== undefined && { notes: notes?.trim() || null }),
      version: { increment: 1 },
    };

    const txResult = await prisma.$transaction(async (tx) => {
      if (version !== undefined) {
        const updated = await tx.accreditation.updateMany({
          where: { id, version, deletedAt: null },
          data: updateData,
        });
        if (updated.count === 0) return null;
      } else {
        await tx.accreditation.update({ where: { id }, data: updateData });
      }

      const accreditation = await tx.accreditation.findUniqueOrThrow({
        where: { id },
        include: {
          company: { select: { id: true, name: true, type: true, industry: true, status: true } },
        },
      });

      const accreditationResult =
        status !== undefined
          ? await onAccreditationUpdated({
              tx,
              branchId: existing.branchId,
              actorId: session.id,
              actorName: session.name,
              companyId: existing.companyId,
              companyName: existing.company.name,
              newStatus: status,
              previousStatus: existing.status,
            })
          : { companyPromoted: false, notifyQueue: [] };

      return {
        accreditation,
        companyPromoted: accreditationResult.companyPromoted,
        notifyQueue: accreditationResult.notifyQueue,
      };
    });

    if (!txResult) return conflictResponse("accreditation");
    const { accreditation, companyPromoted, notifyQueue } = txResult;

    for (const notice of notifyQueue) {
      await notifyRecordUpdate({
        branchId: existing.branchId,
        actorId: session.id,
        actorName: session.name,
        ...notice,
      });
    }

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "UPDATE",
      entity: "accreditation",
      entityId: id,
      details: {
        companyId: existing.companyId,
        companyName: existing.company.name,
        label: `Accreditation — ${existing.company.name}`,
        version: accreditation.version,
      },
    });
    if (status !== undefined && status !== existing.status) {
      await logAudit({
        userId: session.id,
        branchId: existing.branchId,
        action: "STATUS_CHANGE",
        entity: "accreditation",
        entityId: id,
        details: {
          from: existing.status,
          to: status,
          companyId: existing.companyId,
          companyName: existing.company.name,
          label: `Accreditation — ${existing.company.name}`,
        },
      });
      await notifyRecordUpdate({
        branchId: existing.branchId,
        actorId: session.id,
        actorName: session.name,
        type: "ACCREDITATION_STATUS",
        severity: status === "REJECTED" ? "warning" : "info",
        recordName: `Accreditation — ${existing.company.name}`,
        changeSummary: `Status changed from ${existing.status.replace(/_/g, " ")} to ${status.replace(/_/g, " ")}`,
        recordUrl: `/accreditations/${id}`,
        dueAt: accreditation.decisionAt ?? accreditation.submittedAt,
      });
    }

    return NextResponse.json({ ...accreditation, companyPromoted });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating accreditation:", error);
    return NextResponse.json({ error: "Failed to update accreditation" }, { status: 500 });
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
    const existing = await prisma.accreditation.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: { company: { select: { name: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    await prisma.accreditation.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "SOFT_DELETE",
      entity: "accreditation",
      entityId: id,
      details: {
        companyId: existing.companyId,
        companyName: existing.company.name,
        label: `Accreditation — ${existing.company.name}`,
      },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting accreditation:", error);
    return NextResponse.json({ error: "Failed to delete accreditation" }, { status: 500 });
  }
}
