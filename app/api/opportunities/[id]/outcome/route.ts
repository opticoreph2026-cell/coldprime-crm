import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { isValidStatus, resolveStatusSemantic } from "@/lib/status";
import type { StatusLike } from "@/lib/status";
import { parseOr400, readJson } from "@/lib/validations";
import { opportunityOutcomeSchema } from "@/lib/validations/opportunity";
import { conflictResponse } from "@/lib/concurrency";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { toNumberOrNull } from "@/lib/opportunities/util";
import { notifyRecordUpdate } from "@/lib/notifications";
import { onOpportunityOutcome } from "@/lib/sales-automation";
import { triggerWorkflowsSafe } from "@/lib/workflow-engine";

const CLOSING_SEMANTICS = new Set(["won", "lost", "disqualified"]);

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const existing = await prisma.opportunity.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: { company: { select: { name: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const parsed = parseOr400(opportunityOutcomeSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (!body.status) {
      return NextResponse.json({ error: "An outcome status is required" }, { status: 400 });
    }
    if (!(await isValidStatus(existing.branchId, "opportunity", body.status))) {
      return NextResponse.json({ error: `Invalid status: ${body.status}` }, { status: 400 });
    }

    const definitions: StatusLike[] = await prisma.statusDefinition.findMany({
      where: { branchId: existing.branchId, type: "opportunity", isActive: true },
      select: { name: true, semantic: true, probability: true },
    });
    const semantic = resolveStatusSemantic(body.status, definitions);
    if (!CLOSING_SEMANTICS.has(semantic)) {
      return NextResponse.json(
        { error: `Status "${body.status}" is not a closing outcome status` },
        { status: 400 }
      );
    }

    if (body.competitorId) {
      const competitor = await prisma.competitor.findFirst({
        where: { id: body.competitorId, branchId: existing.branchId, deletedAt: null },
        select: { id: true },
      });
      if (!competitor) {
        return NextResponse.json({ error: "Competitor not found in your branch" }, { status: 400 });
      }
    }

    const now = new Date();
    const updateData = {
      status: body.status,
      outcomeReason: body.outcomeReason?.trim() || null,
      outcomeNotes: body.outcomeNotes?.trim() || null,
      outcomePriceGap: body.outcomePriceGap !== undefined ? toNumberOrNull(body.outcomePriceGap) : existing.outcomePriceGap,
      ...(body.competitorId !== undefined && {
        competitorId: body.competitorId || null,
      }),
      outcomeRecordedAt: now,
      outcomeRecordedById: session.id,
      version: { increment: 1 },
    };

    const outcomeResult = await prisma.$transaction(async (tx) => {
      if (body.version !== undefined) {
        const updated = await tx.opportunity.updateMany({
          where: { id, version: body.version, deletedAt: null },
          data: updateData,
        });
        if (updated.count === 0) return null;
      } else {
        await tx.opportunity.update({ where: { id }, data: updateData });
      }

      const opportunity = await tx.opportunity.findUniqueOrThrow({ where: { id } });
      const automation = await onOpportunityOutcome({
        tx,
        branchId: existing.branchId,
        actorId: session.id,
        opportunity: {
          id: existing.id,
          companyId: existing.companyId,
          contactId: existing.contactId,
          assignedTo: existing.assignedTo,
          source: existing.source,
          type: existing.type,
          company: existing.company,
        },
        semantic,
        createProject: body.createProject,
        projectName: body.projectName,
      });

      return { opportunity, automation };
    });

    if (!outcomeResult) return conflictResponse("opportunity");
    const { opportunity, automation } = outcomeResult;
    const label = existing.company?.name || "Opportunity";
    const details = {
      companyId: existing.companyId,
      companyName: existing.company?.name || null,
      label,
      from: existing.status,
      to: body.status,
      semantic,
      outcomeReason: updateData.outcomeReason,
      outcomePriceGap: updateData.outcomePriceGap,
    };

    if (existing.status !== body.status) {
      await logAudit({
        userId: session.id,
        branchId: existing.branchId,
        action: "STATUS_CHANGE",
        entity: "opportunity",
        entityId: id,
        details,
      });
      await triggerWorkflowsSafe({
        branchId: existing.branchId,
        entity: "opportunity",
        triggerEvent: "STATUS_CHANGE",
        recordId: id,
        recordLabel: label,
        recordUrl: `/opportunities/${id}`,
        actorId: session.id,
        actorName: session.name,
        fromStatus: existing.status,
        toStatus: body.status,
        priority: opportunity.priority,
        value: opportunity.estimatedValue !== null ? Number(opportunity.estimatedValue) : null,
        companyId: existing.companyId,
        opportunityId: id,
        assigneeId: existing.ownerId,
        assignedTo: existing.assignedTo,
        dueDate: opportunity.bidDeadline ?? opportunity.closeDate,
      });
    }
    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "RECORD_OUTCOME",
      entity: "opportunity",
      entityId: id,
      details,
    });

    await notifyRecordUpdate({
      branchId: existing.branchId,
      actorId: session.id,
      actorName: session.name,
      recipientIds: [existing.ownerId],
      type: "OPPORTUNITY_OUTCOME",
      severity: semantic === "won" ? "info" : "warning",
      recordName: label,
      changeSummary: `Marked ${body.status} (${semantic})${updateData.outcomeReason ? ` — ${updateData.outcomeReason}` : ""}`,
      recordUrl: `/opportunities/${id}`,
    });

    return NextResponse.json({
      ...opportunity,
      companyPromoted: automation.companyPromoted,
      createdProject: automation.createdProject ?? null,
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error recording opportunity outcome:", error);
    return NextResponse.json({ error: "Failed to record outcome" }, { status: 500 });
  }
}
