import type { Prisma } from "@/lib/prisma/client/client";
import { resolveStageByIntent, resolveStatusSemantic } from "@/lib/status";
import { selectPrimaryQuoteCandidate } from "@/lib/opportunities/quote-link";
import { isClosingSemantic } from "@/lib/enums";

const OUTBOUND_ACTIVITY_CATEGORIES = new Set(["call", "email", "meeting"]);

async function logAuditTx(
  tx: Prisma.TransactionClient,
  params: {
    userId?: string | null;
    branchId: string;
    action: string;
    entity: string;
    entityId?: string | null;
    details?: Record<string, unknown>;
  }
) {
  await tx.auditLog.create({
    data: {
      userId: params.userId ?? null,
      branchId: params.branchId,
      action: params.action,
      entity: params.entity,
      entityId: params.entityId ?? null,
      details: (params.details ? JSON.parse(JSON.stringify(params.details)) : {}) as Prisma.InputJsonValue,
    },
  });
}

/**
 * Promote a Company from `Prospect` or `Pending` -> `Active` when it passes
 * Accreditation, gets an accepted Quotation, or wins an Opportunity.
 * Never overwrites `Inactive` or `Archived` accounts.
 */
export async function promoteCompanyToActive(params: {
  tx: Prisma.TransactionClient;
  branchId: string;
  companyId?: string | null;
  actorId: string;
  reason: string;
}): Promise<boolean> {
  const { tx, branchId, companyId, actorId, reason } = params;
  if (!companyId) return false;

  const company = await tx.company.findFirst({
    where: { id: companyId, branchId, deletedAt: null },
    select: { id: true, name: true, status: true },
  });
  if (!company) return false;

  if (company.status !== "Prospect" && company.status !== "Pending") {
    return false;
  }

  const activeDef = await tx.statusDefinition.findFirst({
    where: { branchId, type: "company", name: "Active", isActive: true },
    select: { name: true },
  });
  const targetStatus = activeDef?.name || "Active";

  await tx.company.update({
    where: { id: company.id },
    data: { status: targetStatus, version: { increment: 1 } },
  });

  await logAuditTx(tx, {
    userId: actorId,
    branchId,
    action: "STATUS_CHANGE",
    entity: "company",
    entityId: company.id,
    details: {
      from: company.status,
      to: targetStatus,
      reason,
      label: company.name,
      automated: true,
    },
  });

  return true;
}

/**
 * Advance an `open` Opportunity forward if `targetStage` has a strictly higher
 * progression order/probability than its current stage.
 */
async function advanceOpenOpportunityStage(params: {
  tx: Prisma.TransactionClient;
  branchId: string;
  opportunityId: string;
  actorId: string;
  intent: "contacted" | "technical_review" | "quoted" | "negotiation";
  reason: string;
}): Promise<{ changed: boolean; from?: string; to?: string; ownerId?: string | null; companyName?: string | null }> {
  const { tx, branchId, opportunityId, actorId, intent, reason } = params;

  const opp = await tx.opportunity.findFirst({
    where: { id: opportunityId, branchId, deletedAt: null },
    include: { company: { select: { name: true } } },
  });
  if (!opp) return { changed: false };

  const defs = await tx.statusDefinition.findMany({
    where: { branchId, type: "opportunity", isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { name: true, semantic: true, probability: true, sortOrder: true },
  });

  const currentSemantic = resolveStatusSemantic(opp.status, defs);
  if (currentSemantic !== "open") return { changed: false };

  const currentDef = defs.find((d) => d.name === opp.status);
  const targetDef = resolveStageByIntent(defs, intent);
  if (!targetDef || targetDef.name === opp.status) return { changed: false };

  const currentProb = currentDef?.probability ?? 0;
  const targetProb = targetDef.probability ?? 0;
  const currentSort = currentDef?.sortOrder ?? 0;
  const targetSort = targetDef.sortOrder ?? 0;

  if (targetProb <= currentProb && targetSort <= currentSort) {
    return { changed: false };
  }

  await tx.opportunity.update({
    where: { id: opp.id },
    data: { status: targetDef.name, version: { increment: 1 } },
  });

  await logAuditTx(tx, {
    userId: actorId,
    branchId,
    action: "STATUS_CHANGE",
    entity: "opportunity",
    entityId: opp.id,
    details: {
      from: opp.status,
      to: targetDef.name,
      reason,
      label: opp.company?.name || "Opportunity",
      automated: true,
    },
  });

  return {
    changed: true,
    from: opp.status,
    to: targetDef.name,
    ownerId: opp.ownerId,
    companyName: opp.company?.name ?? null,
  };
}

/**
 * Automated Sales hook when an Activity is created or updated.
 * - Updates Opportunity `lastContactDate` and `nextFollowUp` on outbound touches
 * - Advances opening `New` Opportunity / Lead -> `Contacted`
 */
export async function onActivityLogged(params: {
  tx: Prisma.TransactionClient;
  branchId: string;
  actorId: string;
  activity: {
    category: string;
    date: Date;
    nextFollowUp?: Date | null;
    opportunityId?: string | null;
    leadId?: string | null;
  };
}): Promise<{ opportunityAdvancedTo?: string; leadAdvancedTo?: string }> {
  const { tx, branchId, actorId, activity } = params;
  const isOutbound = OUTBOUND_ACTIVITY_CATEGORIES.has(activity.category);
  const result: { opportunityAdvancedTo?: string; leadAdvancedTo?: string } = {};

  if (activity.opportunityId && isOutbound) {
    const opp = await tx.opportunity.findFirst({
      where: { id: activity.opportunityId, branchId, deletedAt: null },
      select: { id: true, lastContactDate: true, nextFollowUp: true },
    });
    if (opp) {
      const updateTimestamps: Prisma.OpportunityUpdateInput = {};
      if (!opp.lastContactDate || activity.date > opp.lastContactDate) {
        updateTimestamps.lastContactDate = activity.date;
      }
      if (activity.nextFollowUp && (!opp.nextFollowUp || activity.nextFollowUp > opp.nextFollowUp)) {
        updateTimestamps.nextFollowUp = activity.nextFollowUp;
      }
      if (Object.keys(updateTimestamps).length > 0) {
        await tx.opportunity.update({
          where: { id: opp.id },
          data: updateTimestamps,
        });
      }

      const adv = await advanceOpportunityStageIfNeeded({
        tx,
        branchId,
        opportunityId: opp.id,
        actorId,
        reason: `Activity logged (${activity.category})`,
      });
      if (adv) result.opportunityAdvancedTo = adv;
    }
  }

  if (activity.leadId && isOutbound) {
    const lead = await tx.lead.findFirst({
      where: { id: activity.leadId, branchId, deletedAt: null, convertedAt: null },
      select: { id: true, status: true, title: true, companyName: true },
    });
    if (lead) {
      const defs = await tx.statusDefinition.findMany({
        where: { branchId, type: "lead", isActive: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { name: true, semantic: true, probability: true, sortOrder: true },
      });
      const currentSem = resolveStatusSemantic(lead.status, defs);
      const firstOpen = resolveStageByIntent(defs, "new");
      const contactedStage = resolveStageByIntent(defs, "contacted");
      if (
        currentSem === "open" &&
        firstOpen &&
        contactedStage &&
        lead.status === firstOpen.name &&
        contactedStage.name !== lead.status
      ) {
        await tx.lead.update({
          where: { id: lead.id },
          data: { status: contactedStage.name, version: { increment: 1 } },
        });
        await logAuditTx(tx, {
          userId: actorId,
          branchId,
          action: "STATUS_CHANGE",
          entity: "lead",
          entityId: lead.id,
          details: {
            statusType: "lead",
            from: lead.status,
            to: contactedStage.name,
            reason: `Activity logged (${activity.category})`,
            label: lead.title || lead.companyName || "Lead",
            automated: true,
          },
        });
        result.leadAdvancedTo = contactedStage.name;
      }
    }
  }

  return result;
}

async function advanceOpportunityStageIfNeeded(params: {
  tx: Prisma.TransactionClient;
  branchId: string;
  opportunityId: string;
  actorId: string;
  reason: string;
}): Promise<string | undefined> {
  const { tx, branchId, opportunityId, actorId, reason } = params;
  const opp = await tx.opportunity.findFirst({
    where: { id: opportunityId, branchId, deletedAt: null },
    select: { status: true },
  });
  if (!opp) return undefined;

  const defs = await tx.statusDefinition.findMany({
    where: { branchId, type: "opportunity", isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { name: true, semantic: true, probability: true, sortOrder: true },
  });
  const firstOpen = resolveStageByIntent(defs, "new");
  if (!firstOpen || opp.status !== firstOpen.name) return undefined;

  const res = await advanceOpenOpportunityStage({
    tx,
    branchId,
    opportunityId,
    actorId,
    intent: "contacted",
    reason,
  });
  return res.changed ? res.to : undefined;
}

/**
 * Sync linked Opportunity, competing Quotations, and Account status when a Quotation
 * status transitions to `ISSUED`, `ACCEPTED`, or `CANCELLED`.
 */
export async function onQuotationStatusChanged(params: {
  tx: Prisma.TransactionClient;
  branchId: string;
  actorId: string;
  actorName: string;
  quotation: {
    id: string;
    quoteNumber: string;
    title: string;
    status: string;
    opportunityId: string | null;
    companyId: string | null;
    currentRevisionNumber: number;
  };
  previousStatus: string;
}): Promise<{
  opportunityUpdated?: { id: string; from: string; to: string };
  companyPromoted?: boolean;
  notifyQueue: Array<{
    recipientIds: string[];
    type: string;
    severity?: "info" | "warning" | "critical";
    recordName: string;
    changeSummary: string;
    recordUrl: string;
  }>;
}> {
  const { tx, branchId, actorId, quotation, previousStatus } = params;
  const notifyQueue: Array<{
    recipientIds: string[];
    type: string;
    severity?: "info" | "warning" | "critical";
    recordName: string;
    changeSummary: string;
    recordUrl: string;
  }> = [];

  if (quotation.status === previousStatus) {
    return { notifyQueue };
  }

  let opportunityUpdated: { id: string; from: string; to: string } | undefined;
  let companyPromoted = false;

  if (quotation.status === "ISSUED" && quotation.opportunityId) {
    const adv = await advanceOpenOpportunityStage({
      tx,
      branchId,
      opportunityId: quotation.opportunityId,
      actorId,
      intent: "quoted",
      reason: `Quotation ${quotation.quoteNumber} issued`,
    });
    if (adv.changed && adv.from && adv.to) {
      opportunityUpdated = { id: quotation.opportunityId, from: adv.from, to: adv.to };
      if (adv.ownerId && adv.ownerId !== actorId) {
        notifyQueue.push({
          recipientIds: [adv.ownerId],
          type: "OPPORTUNITY_STAGE_AUTO",
          recordName: adv.companyName || quotation.title,
          changeSummary: `moved Opportunity stage ${adv.from} -> ${adv.to} because Quotation ${quotation.quoteNumber} was issued`,
          recordUrl: `/opportunities/${quotation.opportunityId}`,
        });
      }
    }
  }

  if (quotation.status === "ACCEPTED") {
    // Supersede competing DRAFT / IN_REVIEW / ISSUED quotations on the same Opportunity
    if (quotation.opportunityId) {
      await tx.quotation.updateMany({
        where: {
          branchId,
          opportunityId: quotation.opportunityId,
          id: { not: quotation.id },
          deletedAt: null,
          status: { in: ["DRAFT", "IN_REVIEW", "ISSUED"] },
        },
        data: { status: "SUPERSEDED", version: { increment: 1 } },
      });

      const opp = await tx.opportunity.findFirst({
        where: { id: quotation.opportunityId, branchId, deletedAt: null },
        include: { company: { select: { name: true } } },
      });
      if (opp) {
        const defs = await tx.statusDefinition.findMany({
          where: { branchId, type: "opportunity", isActive: true },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          select: { name: true, semantic: true, probability: true, sortOrder: true },
        });
        const currentSem = resolveStatusSemantic(opp.status, defs);
        const wonStage = resolveStageByIntent(defs, "won");

        const currentRev = await tx.quotationRevision.findFirst({
          where: {
            quotationId: quotation.id,
            revisionNumber: quotation.currentRevisionNumber,
          },
          select: { grossInclusive: true },
        });

        if (!isClosingSemantic(currentSem) && wonStage && opp.status !== wonStage.name) {
          await tx.opportunity.update({
            where: { id: opp.id },
            data: {
              status: wonStage.name,
              outcomeReason: opp.outcomeReason || "Quotation Accepted",
              outcomeNotes:
                opp.outcomeNotes ||
                `Automatically closed from accepted Quotation ${quotation.quoteNumber} Rev ${quotation.currentRevisionNumber}.`,
              outcomeRecordedAt: opp.outcomeRecordedAt ?? new Date(),
              outcomeRecordedById: opp.outcomeRecordedById ?? actorId,
              ...(currentRev?.grossInclusive !== undefined && {
                estimatedValue: currentRev.grossInclusive,
              }),
              version: { increment: 1 },
            },
          });

          await logAuditTx(tx, {
            userId: actorId,
            branchId,
            action: "STATUS_CHANGE",
            entity: "opportunity",
            entityId: opp.id,
            details: {
              from: opp.status,
              to: wonStage.name,
              semantic: "won",
              reason: `Quotation ${quotation.quoteNumber} accepted`,
              label: opp.company?.name || "Opportunity",
              automated: true,
            },
          });

          opportunityUpdated = { id: opp.id, from: opp.status, to: wonStage.name };
          if (opp.ownerId && opp.ownerId !== actorId) {
            notifyQueue.push({
              recipientIds: [opp.ownerId],
              type: "OPPORTUNITY_OUTCOME",
              recordName: opp.company?.name || quotation.title,
              changeSummary: `closed Opportunity as ${wonStage.name} after Quotation ${quotation.quoteNumber} was accepted`,
              recordUrl: `/opportunities/${opp.id}`,
            });
          }
        } else if (currentRev?.grossInclusive !== undefined) {
          await tx.opportunity.update({
            where: { id: opp.id },
            data: { estimatedValue: currentRev.grossInclusive, version: { increment: 1 } },
          });
        }
      }
    }

    const companyTargetId = quotation.companyId;
    if (companyTargetId) {
      companyPromoted = await promoteCompanyToActive({
        tx,
        branchId,
        companyId: companyTargetId,
        actorId,
        reason: `Quotation ${quotation.quoteNumber} accepted`,
      });
    }
  } else if (quotation.opportunityId) {
    await syncOpportunityEstimatedValueFromQuotes(tx, quotation.opportunityId);
  }

  return { opportunityUpdated, companyPromoted, notifyQueue };
}

/**
 * Keep `Opportunity.estimatedValue` synchronized with the primary non-cancelled,
 * non-superseded Quotation linked to that Opportunity (`ACCEPTED > ISSUED > IN_REVIEW > DRAFT`).
 */
export async function syncOpportunityEstimatedValueFromQuotes(
  tx: Prisma.TransactionClient,
  opportunityId?: string | null
): Promise<boolean> {
  if (!opportunityId) return false;
  const opp = await tx.opportunity.findFirst({
    where: { id: opportunityId, deletedAt: null },
    select: { id: true, estimatedValue: true },
  });
  if (!opp) return false;

  const quotes = await tx.quotation.findMany({
    where: {
      opportunityId,
      deletedAt: null,
      status: { notIn: ["CANCELLED", "SUPERSEDED"] },
    },
    select: {
      id: true,
      opportunityId: true,
      quoteNumber: true,
      status: true,
      currentRevisionNumber: true,
      updatedAt: true,
      revisions: {
        select: {
          id: true,
          revisionNumber: true,
          grossInclusive: true,
          discountAmount: true,
          vatAmount: true,
          internalCost: true,
        },
      },
    },
  });

  const primary = selectPrimaryQuoteCandidate(quotes);
  if (!primary) return false;

  const rev =
    primary.revisions.find((r) => r.revisionNumber === primary.currentRevisionNumber) ??
    primary.revisions[0];
  if (!rev || rev.grossInclusive === undefined || rev.grossInclusive === null) return false;

  if (Number(opp.estimatedValue ?? -1) === Number(rev.grossInclusive)) {
    return false;
  }

  await tx.opportunity.update({
    where: { id: opp.id },
    data: { estimatedValue: String(rev.grossInclusive), version: { increment: 1 } },
  });
  return true;
}

/**
 * Automated Sales hook when an Opportunity closes (`won` / `lost` / `disqualified`).
 * - When `won`: promotes `Prospect`/`Pending` Company -> `Active`, promotes latest
 *   ISSUED quote -> ACCEPTED (or keeps existing ACCEPTED), supersedes peers, and
 *   optionally creates a linked delivery `Project`.
 * - When `lost`/`disqualified`: cancels open `DRAFT` / `IN_REVIEW` / `ISSUED` Quotations.
 */
export async function onOpportunityOutcome(params: {
  tx: Prisma.TransactionClient;
  branchId: string;
  actorId: string;
  opportunity: {
    id: string;
    companyId: string | null;
    contactId: string | null;
    assignedTo: string | null;
    source: string | null;
    type: string;
    company?: { name: string } | null;
  };
  semantic: string;
  createProject?: boolean;
  projectName?: string | null;
}): Promise<{
  companyPromoted: boolean;
  createdProject?: { id: string; projectName: string; status: string };
}> {
  const { tx, branchId, actorId, opportunity, semantic, createProject, projectName } = params;
  let companyPromoted = false;
  let createdProject: { id: string; projectName: string; status: string } | undefined;

  if (semantic === "won") {
    companyPromoted = await promoteCompanyToActive({
      tx,
      branchId,
      companyId: opportunity.companyId,
      actorId,
      reason: "Opportunity won",
    });

    const quotes = await tx.quotation.findMany({
      where: {
        branchId,
        opportunityId: opportunity.id,
        deletedAt: null,
        status: { in: ["ACCEPTED", "ISSUED"] },
      },
      orderBy: [{ updatedAt: "desc" }],
      select: {
        id: true,
        opportunityId: true,
        quoteNumber: true,
        status: true,
        currentRevisionNumber: true,
        updatedAt: true,
        revisions: {
          select: {
            id: true,
            revisionNumber: true,
            isFrozen: true,
            grossInclusive: true,
            discountAmount: true,
            vatAmount: true,
            internalCost: true,
          },
        },
      },
    });

    let winningQuote = quotes.find((q) => q.status === "ACCEPTED") ?? quotes[0] ?? null;

    if (winningQuote && winningQuote.status === "ISSUED") {
      const now = new Date();
      const activeRev =
        winningQuote.revisions.find(
          (r) => r.revisionNumber === winningQuote!.currentRevisionNumber
        ) ?? winningQuote.revisions[0];
      if (activeRev && !activeRev.isFrozen) {
        await tx.quotationRevision.update({
          where: { id: activeRev.id },
          data: { isFrozen: true },
        });
      }
      await tx.quotation.update({
        where: { id: winningQuote.id },
        data: {
          status: "ACCEPTED",
          acceptedAt: now,
          version: { increment: 1 },
        },
      });
      await logAuditTx(tx, {
        userId: actorId,
        branchId,
        action: "STATUS_CHANGE",
        entity: "quotation",
        entityId: winningQuote.id,
        details: {
          quoteNumber: winningQuote.quoteNumber,
          from: "ISSUED",
          to: "ACCEPTED",
          opportunityId: opportunity.id,
          label: `${winningQuote.quoteNumber} (auto-accepted on Opportunity Win)`,
          automated: true,
        },
      });
      winningQuote = { ...winningQuote, status: "ACCEPTED" };
    }

    if (winningQuote?.status === "ACCEPTED") {
      await tx.quotation.updateMany({
        where: {
          branchId,
          opportunityId: opportunity.id,
          id: { not: winningQuote.id },
          deletedAt: null,
          status: { in: ["DRAFT", "IN_REVIEW", "ISSUED"] },
        },
        data: { status: "SUPERSEDED", version: { increment: 1 } },
      });
      await syncOpportunityEstimatedValueFromQuotes(tx, opportunity.id);
    }

    if (createProject && opportunity.companyId) {
      const existingProj = await tx.project.findFirst({
        where: { branchId, opportunityId: opportunity.id, deletedAt: null },
        select: { id: true, projectName: true, status: true },
      });
      if (!existingProj) {
        const projDefs = await tx.statusDefinition.findMany({
          where: { branchId, type: "project", isActive: true },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          select: { name: true },
        });
        const approvedStatus =
          projDefs.find((s) => s.name === "Approved")?.name ??
          projDefs[0]?.name ??
          "Approved";

        const created = await tx.project.create({
          data: {
            branchId,
            companyId: opportunity.companyId,
            contactId: opportunity.contactId,
            opportunityId: opportunity.id,
            quotationId: winningQuote?.id ?? null,
            projectName:
              projectName?.trim() ||
              `${opportunity.company?.name || "Client"} — Delivery Project`,
            projectType: opportunity.type,
            status: approvedStatus,
            assignedTo: opportunity.assignedTo,
            source: opportunity.source,
            startDate: new Date(),
          },
          select: { id: true, projectName: true, status: true },
        });
        await logAuditTx(tx, {
          userId: actorId,
          branchId,
          action: "CREATE",
          entity: "project",
          entityId: created.id,
          details: {
            companyId: opportunity.companyId,
            opportunityId: opportunity.id,
            quotationId: winningQuote?.id ?? null,
            label: created.projectName,
            automated: true,
          },
        });
        createdProject = created;
      }
    }
  } else if (semantic === "lost" || semantic === "disqualified") {
    await tx.quotation.updateMany({
      where: {
        branchId,
        opportunityId: opportunity.id,
        deletedAt: null,
        status: { in: ["DRAFT", "IN_REVIEW", "ISSUED"] },
      },
      data: { status: "CANCELLED", version: { increment: 1 } },
    });
  }

  return { companyPromoted, createdProject };
}

/**
 * Automated Sales hook when an Accreditation transitions to `ACCREDITED`:
 * promotes `Prospect`/`Pending` Company -> `Active` and notifies owners of open
 * Opportunities for that account.
 */
export async function onAccreditationUpdated(params: {
  tx: Prisma.TransactionClient;
  branchId: string;
  actorId: string;
  actorName: string;
  companyId: string;
  companyName: string;
  newStatus: string;
  previousStatus: string;
}): Promise<{
  companyPromoted: boolean;
  notifyQueue: Array<{
    recipientIds: string[];
    type: string;
    severity?: "info" | "warning" | "critical";
    recordName: string;
    changeSummary: string;
    recordUrl: string;
  }>;
}> {
  const { tx, branchId, actorId, companyId, companyName, newStatus, previousStatus } =
    params;

  if (newStatus !== "ACCREDITED" || previousStatus === "ACCREDITED") {
    return { companyPromoted: false, notifyQueue: [] };
  }

  const promoted = await promoteCompanyToActive({
    tx,
    branchId,
    companyId,
    actorId,
    reason: "Account accreditation approved",
  });

  const openOpps = await tx.opportunity.findMany({
    where: { branchId, companyId, deletedAt: null },
    select: { ownerId: true, status: true },
  });
  const defs = await tx.statusDefinition.findMany({
    where: { branchId, type: "opportunity", isActive: true },
    select: { name: true, semantic: true, probability: true },
  });
  const ownerIds = new Set<string>();
  for (const opp of openOpps) {
    if (!opp.ownerId || opp.ownerId === actorId) continue;
    const sem = resolveStatusSemantic(opp.status, defs);
    if (sem === "open") ownerIds.add(opp.ownerId);
  }

  const notifyQueue =
    ownerIds.size > 0
      ? [
          {
            recipientIds: [...ownerIds],
            type: "ACCOUNT_ACCREDITED",
            severity: "info" as const,
            recordName: companyName,
            changeSummary:
              "account achieved ACCREDITED status — open opportunities are cleared to proceed",
            recordUrl: `/companies/${companyId}`,
          },
        ]
      : [];

  return { companyPromoted: promoted, notifyQueue };
}
