import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { quotationUpdateSchema } from "@/lib/validations/phase4";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { conflictResponse } from "@/lib/concurrency";
import { logAudit } from "@/lib/audit";
import { toDateOrNull } from "@/lib/opportunities/util";
import { normalizeStoredProfile, runQuotationPricing } from "@/lib/quotations/defaults";
import {
  dbLineToQuoteLine,
  loadActivePriceBookEntries,
  projectQuotationRevisionForViewer,
  recomputeAndPersistRevision,
  type RawQuotationRevision,
} from "@/lib/quotations/project";
import { diffRevisionLines } from "@/lib/quotations/diff";
import { formatManilaDateTime, notifyRecordUpdate } from "@/lib/notifications";
import {
  onQuotationStatusChanged,
  syncOpportunityEstimatedValueFromQuotes,
} from "@/lib/sales-automation";
import {
  canTransitionQuotationStatus,
  describeQuotationTransitionRule,
} from "@/lib/quotations/transitions";
import { evaluateQuotationApprovalPolicy } from "@/lib/quotations/approvals";
import { triggerWorkflowsSafe } from "@/lib/workflow-engine";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const canViewCost = viewer.capabilities.has("cost.view");
    const canViewMargin = viewer.capabilities.has("margin.view");
    const { id } = await params;

    const { searchParams } = new URL(request.url);
    const revParam = searchParams.get("revision");
    const compareParam = searchParams.get("compareWith");

    const quotation = await prisma.quotation.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        company: { select: { id: true, name: true } },
        opportunity: {
          select: {
            id: true,
            status: true,
            type: true,
            company: { select: { id: true, name: true } },
          },
        },
        owner: { select: { id: true, name: true, email: true } },
        assignee: { select: { id: true, name: true, email: true } },
        assignedBy: { select: { id: true, name: true } },
        approvedBy: { select: { id: true, name: true } },
        approvalRequests: {
          orderBy: [{ createdAt: "desc" }],
          include: {
            requestedBy: { select: { id: true, name: true } },
            approver: { select: { id: true, name: true } },
          },
        },
        projects: {
          where: { deletedAt: null },
          select: { id: true, projectName: true, status: true },
        },
        documents: {
          orderBy: [{ createdAt: "desc" }],
        },
        revisions: {
          orderBy: [{ revisionNumber: "desc" }],
          include: {
            createdBy: { select: { id: true, name: true } },
          },
        },
      },
    });

    if (!quotation) {
      return NextResponse.json({ error: "Quotation not found" }, { status: 404 });
    }

    const targetRevNumber = revParam
      ? parseInt(revParam, 10) || quotation.currentRevisionNumber
      : quotation.currentRevisionNumber;

    const activeRevMeta =
      quotation.revisions.find((r) => r.revisionNumber === targetRevNumber) ??
      quotation.revisions[0] ??
      null;

    let activeRevisionFull: RawQuotationRevision | null = null;
    let findings: ReturnType<typeof runQuotationPricing>["findings"] = [];

    if (activeRevMeta) {
      const fullRev = await prisma.quotationRevision.findUnique({
        where: { id: activeRevMeta.id },
        include: {
          optionGroups: { orderBy: [{ sortOrder: "asc" }] },
          lines: { orderBy: [{ sortOrder: "asc" }] },
        },
      });
      if (fullRev) {
        activeRevisionFull = fullRev as unknown as RawQuotationRevision;
        const unselectedIds = new Set(
          fullRev.optionGroups.filter((g) => !g.isSelected).map((g) => g.id)
        );
        const activeLines = fullRev.lines.filter(
          (l) => !l.optionGroupId || !unselectedIds.has(l.optionGroupId)
        );
        const priceBookEntries = await prisma.$transaction((tx) =>
          loadActivePriceBookEntries(tx, quotation.branchId)
        );
        const lintResult = runQuotationPricing({
          lines: activeLines.map((l, idx) => dbLineToQuoteLine(l, idx)),
          profile: normalizeStoredProfile(fullRev.pricingProfile),
          priceBookEntries,
        });
        findings = lintResult.findings;
      }
    }

    let diff: ReturnType<typeof diffRevisionLines> | null = null;
    if (compareParam && activeRevisionFull?.lines) {
      const compareNum = parseInt(compareParam, 10);
      const baseMeta = quotation.revisions.find((r) => r.revisionNumber === compareNum);
      if (baseMeta) {
        const baseLines = await prisma.quotationLine.findMany({
          where: { revisionId: baseMeta.id },
          orderBy: [{ sortOrder: "asc" }],
        });
        diff = diffRevisionLines(
          baseLines.map((l) => ({
            id: l.id,
            section: l.section,
            category: l.category,
            description: l.description,
            quantity: String(l.quantity),
            unit: l.unit,
            clientLineTotal: String(l.clientLineTotal),
          })),
          activeRevisionFull.lines.map((l) => ({
            id: l.id,
            section: l.section,
            category: l.category,
            description: l.description,
            quantity: String(l.quantity),
            unit: l.unit,
            clientLineTotal: String(l.clientLineTotal),
          }))
        );
      }
    }

    const branchProfile = await prisma.branchProfile.findUnique({
      where: { branchId: quotation.branchId },
    });

    const activeTotals = (activeRevisionFull?.totals ?? {}) as {
      clientTotalBeforeDiscount?: string;
      totalDiscount?: string;
      netExclusive?: string;
      margin?: string;
    };

    const approvalEval = evaluateQuotationApprovalPolicy(activeTotals, {
      discountApprovalEnabled: branchProfile?.discountApprovalEnabled ?? false,
      maxAutoDiscountBps: branchProfile?.maxAutoDiscountBps ?? 2500,
      minAutoMarginBps: branchProfile?.minAutoMarginBps ?? 1500,
      poApprovalThreshold: Number(branchProfile?.poApprovalThreshold ?? 500000),
      approverRole: branchProfile?.approverRole ?? "HEAD_ADMIN",
    });

    const hasApprovedRequest = quotation.approvalRequests.some((r) => r.status === "APPROVED");
    const hasPendingRequest = quotation.approvalRequests.some((r) => r.status === "PENDING");

    return NextResponse.json({
      id: quotation.id,
      branchId: quotation.branchId,
      quoteNumber: quotation.quoteNumber,
      title: quotation.title,
      status: quotation.status,
      vatDisplayMode: quotation.vatDisplayMode,
      validUntil: quotation.validUntil,
      dueDate: quotation.dueDate,
      priority: quotation.priority,
      issuedAt: quotation.issuedAt,
      acceptedAt: quotation.acceptedAt,
      approvedAt: quotation.approvedAt,
      approvedBy: quotation.approvedBy,
      customerPoNumber: quotation.customerPoNumber,
      customerPoDate: quotation.customerPoDate,
      customerPoNotes: quotation.customerPoNotes,
      assignedAt: quotation.assignedAt,
      currentRevisionNumber: quotation.currentRevisionNumber,
      notes: quotation.notes,
      version: quotation.version,
      createdAt: quotation.createdAt,
      updatedAt: quotation.updatedAt,
      company: quotation.company,
      opportunity: quotation.opportunity,
      owner: quotation.owner,
      assignee: quotation.assignee,
      assignedBy: quotation.assignedBy,
      projects: quotation.projects,
      documents: quotation.documents,
      approvalRequests: quotation.approvalRequests,
      approvalEvaluation: {
        requiresApproval: approvalEval.requiresApproval,
        reasons: canViewMargin ? approvalEval.reasons : [],
        discountBps: approvalEval.discountBps,
        ...(canViewMargin ? { marginBps: approvalEval.marginBps } : {}),
        hasApprovedRequest,
        hasPendingRequest,
      },
      revisions: quotation.revisions.map((rev) => ({
        ...projectQuotationRevisionForViewer(rev as unknown as RawQuotationRevision, {
          canViewCost,
          canViewMargin,
        }),
        createdBy: rev.createdBy,
      })),
      activeRevision: activeRevisionFull
        ? projectQuotationRevisionForViewer(activeRevisionFull, {
            canViewCost,
            canViewMargin,
          })
        : null,
      findings,
      diff,
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching quotation:", error);
    return NextResponse.json({ error: "Failed to fetch quotation" }, { status: 500 });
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

    const existing = await prisma.quotation.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: { revisions: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Quotation not found" }, { status: 404 });
    }

    const parsed = parseOr400(quotationUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (body.opportunityId) {
      const opp = await prisma.opportunity.findFirst({
        where: { id: body.opportunityId, branchId: existing.branchId, deletedAt: null },
        select: { id: true },
      });
      if (!opp) {
        return NextResponse.json({ error: "Opportunity not found in your branch" }, { status: 400 });
      }
    }

    if (body.companyId) {
      const comp = await prisma.company.findFirst({
        where: { id: body.companyId, branchId: existing.branchId, deletedAt: null },
        select: { id: true },
      });
      if (!comp) {
        return NextResponse.json({ error: "Company not found in your branch" }, { status: 400 });
      }
    }

    if (body.assigneeId) {
      const assigneeUser = await prisma.user.findFirst({
        where: { id: body.assigneeId, isActive: true },
        select: { id: true },
      });
      if (!assigneeUser) {
        return NextResponse.json({ error: "Selected assignee user was not found or is inactive" }, { status: 400 });
      }
    }

    if (
      body.currentRevisionNumber !== undefined &&
      !existing.revisions.some((r) => r.revisionNumber === body.currentRevisionNumber)
    ) {
      return NextResponse.json(
        { error: `Revision ${body.currentRevisionNumber} does not exist` },
        { status: 400 }
      );
    }

    const assigneeChanged =
      body.assigneeId !== undefined && (body.assigneeId || null) !== existing.assigneeId;
    const dueDateParsed = body.dueDate !== undefined ? toDateOrNull(body.dueDate) : undefined;
    const dueDateChanged =
      dueDateParsed !== undefined &&
      (dueDateParsed?.getTime() ?? null) !== (existing.dueDate?.getTime() ?? null);
    const statusChanged = body.status !== undefined && body.status !== existing.status;

    if (statusChanged && body.status && !canTransitionQuotationStatus(existing.status, body.status)) {
      return NextResponse.json(
        {
          error: describeQuotationTransitionRule(existing.status, body.status),
          code: "INVALID_STATUS_TRANSITION",
        },
        { status: 400 }
      );
    }

    if (statusChanged && existing.status === "ACCEPTED" && body.status !== "ACCEPTED") {
      const linkedProj = await prisma.project.findFirst({
        where: { quotationId: id, deletedAt: null },
        select: { id: true, projectName: true },
      });
      if (linkedProj) {
        return NextResponse.json(
          {
            error: `Cannot reopen accepted quotation while Project "${linkedProj.projectName}" is linked to it.`,
            code: "QUOTATION_ACCEPTED_LOCKED",
          },
          { status: 409 }
        );
      }
    }

    const now = new Date();
    const updateData: Prisma.QuotationUpdateInput = {
      ...(body.title !== undefined && { title: body.title.trim() }),
      ...(body.status !== undefined && { status: body.status }),
      ...(body.status === "ISSUED" && !existing.issuedAt && { issuedAt: now }),
      ...(body.status === "ACCEPTED" && !existing.acceptedAt && { acceptedAt: now }),
      ...(body.vatDisplayMode !== undefined && { vatDisplayMode: body.vatDisplayMode }),
      ...(body.validUntil !== undefined && { validUntil: toDateOrNull(body.validUntil) }),
      ...(dueDateParsed !== undefined && { dueDate: dueDateParsed }),
      ...(body.priority !== undefined && { priority: body.priority }),
      ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
      ...(body.customerPoNumber !== undefined && { customerPoNumber: body.customerPoNumber?.trim() || null }),
      ...(body.customerPoDate !== undefined && { customerPoDate: toDateOrNull(body.customerPoDate) }),
      ...(body.customerPoNotes !== undefined && { customerPoNotes: body.customerPoNotes?.trim() || null }),
      ...(body.currentRevisionNumber !== undefined && {
        currentRevisionNumber: body.currentRevisionNumber,
      }),
      ...(body.assigneeId !== undefined && {
        assignee: body.assigneeId ? { connect: { id: body.assigneeId } } : { disconnect: true },
        assignedBy: body.assigneeId ? { connect: { id: session.id } } : { disconnect: true },
        assignedAt: body.assigneeId ? now : null,
      }),
      ...(body.opportunityId !== undefined && {
        opportunity: body.opportunityId
          ? { connect: { id: body.opportunityId } }
          : { disconnect: true },
      }),
      ...(body.companyId !== undefined && {
        company: body.companyId
          ? { connect: { id: body.companyId } }
          : { disconnect: true },
      }),
      version: { increment: 1 },
    };

    const txResult = await prisma.$transaction(async (tx) => {
      const targetRevNum = body.currentRevisionNumber ?? existing.currentRevisionNumber;
      let targetRevForGate: { id: string; isFrozen: boolean } | null = null;

      if (statusChanged && (body.status === "ISSUED" || body.status === "ACCEPTED")) {
        const targetRev = await tx.quotationRevision.findFirst({
          where: { quotationId: id, revisionNumber: targetRevNum },
          include: {
            optionGroups: { orderBy: [{ sortOrder: "asc" }] },
            lines: { orderBy: [{ sortOrder: "asc" }] },
          },
        });
        const unselectedIds = new Set(
          (targetRev?.optionGroups ?? []).filter((g) => !g.isSelected).map((g) => g.id)
        );
        const selectedLines = (targetRev?.lines ?? []).filter(
          (l) => !l.optionGroupId || !unselectedIds.has(l.optionGroupId)
        );

        if (!targetRev || selectedLines.length === 0) {
          return {
            blocked: true as const,
            message: `Cannot mark quotation ${body.status} while Rev ${targetRevNum} has no active BOQ lines.`,
            findings: [],
          };
        }

        const profile = normalizeStoredProfile(targetRev.pricingProfile);
        if (body.vatDisplayMode !== undefined) {
          profile.vatDisplayMode = body.vatDisplayMode;
        }
        const priceBookEntries = await loadActivePriceBookEntries(tx, existing.branchId);
        const priced = runQuotationPricing({
          lines: selectedLines.map((l, idx) => dbLineToQuoteLine(l, idx)),
          profile,
          priceBookEntries,
        });
        const blockingFindings = priced.findings.filter(
          (f) => f.blocking || f.severity === "error"
        );
        if (blockingFindings.length > 0) {
          return {
            blocked: true as const,
            message: `Resolve ${blockingFindings.length} blocking BOQ error(s) in Rev ${targetRevNum} before marking quotation ${body.status}.`,
            findings: priced.findings,
          };
        }

        // Enforce Setup approval thresholds when issuing a quotation
        if (body.status === "ISSUED") {
          const branchProfile = await tx.branchProfile.findUnique({
            where: { branchId: existing.branchId },
          });
          const approvalCheck = evaluateQuotationApprovalPolicy(priced.pricing.totals, {
            discountApprovalEnabled: branchProfile?.discountApprovalEnabled ?? false,
            maxAutoDiscountBps: branchProfile?.maxAutoDiscountBps ?? 2500,
            minAutoMarginBps: branchProfile?.minAutoMarginBps ?? 1500,
            poApprovalThreshold: Number(branchProfile?.poApprovalThreshold ?? 500000),
            approverRole: branchProfile?.approverRole ?? "HEAD_ADMIN",
          });
          if (approvalCheck.requiresApproval) {
            const approvedReq = await tx.approvalRequest.findFirst({
              where: { quotationId: id, status: "APPROVED" },
              select: { id: true },
            });
            if (!approvedReq) {
              return {
                blocked: true as const,
                message: `Manager approval required before issuing Rev ${targetRevNum}: ${approvalCheck.reasons.join(" ")}`,
                findings: priced.findings,
              };
            }
          }
        }

        targetRevForGate = { id: targetRev.id, isFrozen: targetRev.isFrozen };
      }

      if (body.version !== undefined) {
        const res = await tx.quotation.updateMany({
          where: { id, version: body.version, deletedAt: null },
          data: {
            ...(body.title !== undefined && { title: body.title.trim() }),
            ...(body.status !== undefined && { status: body.status }),
            ...(body.status === "ISSUED" && !existing.issuedAt && { issuedAt: now }),
            ...(body.status === "ACCEPTED" && !existing.acceptedAt && { acceptedAt: now }),
            ...(body.vatDisplayMode !== undefined && { vatDisplayMode: body.vatDisplayMode }),
            ...(body.validUntil !== undefined && { validUntil: toDateOrNull(body.validUntil) }),
            ...(dueDateParsed !== undefined && { dueDate: dueDateParsed }),
            ...(body.priority !== undefined && { priority: body.priority }),
            ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
            ...(body.customerPoNumber !== undefined && {
              customerPoNumber: body.customerPoNumber?.trim() || null,
            }),
            ...(body.customerPoDate !== undefined && {
              customerPoDate: toDateOrNull(body.customerPoDate),
            }),
            ...(body.customerPoNotes !== undefined && {
              customerPoNotes: body.customerPoNotes?.trim() || null,
            }),
            ...(body.currentRevisionNumber !== undefined && {
              currentRevisionNumber: body.currentRevisionNumber,
            }),
            ...(body.assigneeId !== undefined && {
              assigneeId: body.assigneeId || null,
              assignedById: body.assigneeId ? session.id : null,
              assignedAt: body.assigneeId ? now : null,
            }),
            ...(body.opportunityId !== undefined && {
              opportunityId: body.opportunityId || null,
            }),
            ...(body.companyId !== undefined && { companyId: body.companyId || null }),
            version: { increment: 1 },
          },
        });
        if (res.count === 0) return null;
      } else {
        await tx.quotation.update({ where: { id }, data: updateData });
      }

      if (body.vatDisplayMode !== undefined && body.vatDisplayMode !== existing.vatDisplayMode) {
        const activeRev = existing.revisions.find((r) => r.revisionNumber === targetRevNum);
        if (activeRev && !activeRev.isFrozen) {
          const profile = normalizeStoredProfile(activeRev.pricingProfile);
          profile.vatDisplayMode = body.vatDisplayMode;
          await recomputeAndPersistRevision(tx, activeRev.id, existing.branchId, profile);
        }
      }

      if (targetRevForGate && !targetRevForGate.isFrozen) {
        const branchProf = await tx.branchProfile.findUnique({
          where: { branchId: existing.branchId },
          select: { termsTitle: true, termsItems: true },
        });
        await tx.quotationRevision.update({
          where: { id: targetRevForGate.id },
          data: {
            isFrozen: true,
            termsSnapshot: branchProf
              ? ({
                  termsTitle: branchProf.termsTitle,
                  termsItems: branchProf.termsItems,
                } as unknown as Prisma.InputJsonValue)
              : undefined,
          },
        });
      }

      const fresh = await tx.quotation.findUniqueOrThrow({
        where: { id },
        include: {
          assignee: { select: { id: true, name: true, email: true } },
          assignedBy: { select: { id: true, name: true } },
        },
      });

      const automation = statusChanged
        ? await onQuotationStatusChanged({
            tx,
            branchId: existing.branchId,
            actorId: session.id,
            actorName: session.name,
            quotation: {
              id: fresh.id,
              quoteNumber: fresh.quoteNumber,
              title: fresh.title,
              status: fresh.status,
              opportunityId: fresh.opportunityId,
              companyId: fresh.companyId,
              currentRevisionNumber: fresh.currentRevisionNumber,
            },
            previousStatus: existing.status,
          })
        : { notifyQueue: [] };

      if (
        !statusChanged &&
        (body.currentRevisionNumber !== undefined ||
          body.opportunityId !== undefined ||
          body.vatDisplayMode !== undefined)
      ) {
        await syncOpportunityEstimatedValueFromQuotes(tx, fresh.opportunityId);
        if (existing.opportunityId && existing.opportunityId !== fresh.opportunityId) {
          await syncOpportunityEstimatedValueFromQuotes(tx, existing.opportunityId);
        }
      }

      return { blocked: false as const, updated: fresh, automation };
    });

    if (!txResult) {
      return conflictResponse("quotation");
    }
    if (txResult.blocked) {
      return NextResponse.json(
        { error: txResult.message, findings: txResult.findings },
        { status: 422 }
      );
    }
    const { updated, automation } = txResult;

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "UPDATE",
      entity: "quotation",
      entityId: id,
      details: {
        quoteNumber: updated.quoteNumber,
        status: updated.status,
        assigneeId: updated.assigneeId,
        dueDate: updated.dueDate,
        priority: updated.priority,
        currentRevisionNumber: updated.currentRevisionNumber,
        label: `${updated.quoteNumber} - ${updated.title}`,
      },
    });

    if (updated.assigneeId && updated.assigneeId !== session.id && (assigneeChanged || dueDateChanged)) {
      const dueStr = updated.dueDate
        ? ` — due ${formatManilaDateTime(updated.dueDate)}`
        : "";
      await notifyRecordUpdate({
        branchId: existing.branchId,
        recipientIds: [updated.assigneeId],
        includeBranchAdminsFallback: false,
        actorId: session.id,
        actorName: session.name,
        type: assigneeChanged ? "QUOTATION_ASSIGNED" : "QUOTATION_DEADLINE_UPDATED",
        severity:
          updated.priority === "Urgent" || updated.priority === "High"
            ? "warning"
            : "info",
        recordName: `${updated.quoteNumber} — ${updated.title}`,
        changeSummary: assigneeChanged
          ? `assigned Quotation ${updated.quoteNumber} (${updated.priority} priority${dueStr}) to you`
          : `updated Quotation ${updated.quoteNumber} deadline${dueStr}`,
        recordUrl: `/quotations/${updated.id}`,
        dueAt: updated.dueDate,
      });
    }

    for (const item of automation.notifyQueue) {
      await notifyRecordUpdate({
        branchId: existing.branchId,
        actorId: session.id,
        actorName: session.name,
        recipientIds: item.recipientIds,
        includeBranchAdminsFallback: false,
        type: item.type,
        severity: item.severity ?? "info",
        recordName: item.recordName,
        changeSummary: item.changeSummary,
        recordUrl: item.recordUrl,
      });
    }

    if (existing.status !== updated.status) {
      await triggerWorkflowsSafe({
        branchId: existing.branchId,
        entity: "quotation",
        triggerEvent: "STATUS_CHANGE",
        recordId: updated.id,
        recordLabel: `${updated.quoteNumber} - ${updated.title}`,
        recordUrl: `/quotations/${updated.id}`,
        actorId: session.id,
        actorName: session.name,
        fromStatus: existing.status,
        toStatus: updated.status,
        priority: updated.priority,
        companyId: updated.companyId,
        opportunityId: updated.opportunityId,
        assigneeId: updated.assigneeId ?? updated.ownerId,
        dueDate: updated.dueDate,
      });
    }

    return NextResponse.json({
      ...updated,
      automation: {
        opportunityUpdated: automation.opportunityUpdated ?? null,
        companyPromoted: automation.companyPromoted ?? false,
      },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating quotation:", error);
    return NextResponse.json({ error: "Failed to update quotation" }, { status: 500 });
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

    const existing = await prisma.quotation.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
    });
    if (!existing) {
      return NextResponse.json({ error: "Quotation not found" }, { status: 404 });
    }

    await prisma.quotation.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "SOFT_DELETE",
      entity: "quotation",
      entityId: id,
      details: {
        quoteNumber: existing.quoteNumber,
        label: `${existing.quoteNumber} - ${existing.title}`,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting quotation:", error);
    return NextResponse.json({ error: "Failed to delete quotation" }, { status: 500 });
  }
}
