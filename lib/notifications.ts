import { prisma } from "@/lib/prisma";
import { capabilitySet, type Capability } from "@/lib/access";
import { addDaysISO, startOfDayPH, todayPH } from "@/lib/dates";
import { resolveStatusSemantic } from "@/lib/status";

export type NotificationSeverity = "info" | "warning" | "critical";

export function formatManilaDateTime(date: Date = new Date()): string {
  return `${date.toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })} PHT`;
}

export interface NotifyRecordUpdateInput {
  branchId: string;
  actorId: string;
  actorName: string;
  recipientIds?: Array<string | null | undefined>;
  includeBranchAdminsFallback?: boolean;
  type: string;
  severity?: NotificationSeverity;
  recordName: string;
  changeSummary: string;
  costDetailsForAuthorized?: string | null;
  requiresCostCapability?: Capability;
  recordUrl: string;
  dueAt?: Date | null;
  dedupeKey?: string | null;
}

export async function createSingleNotification(input: {
  branchId: string;
  recipientId: string;
  type: string;
  severity?: NotificationSeverity;
  title: string;
  body: string;
  recordUrl?: string | null;
  dueAt?: Date | null;
  dedupeKey?: string | null;
}) {
  if (input.dedupeKey) {
    return prisma.notification.upsert({
      where: {
        recipientId_dedupeKey: {
          recipientId: input.recipientId,
          dedupeKey: input.dedupeKey,
        },
      },
      update: {},
      create: {
        branchId: input.branchId,
        recipientId: input.recipientId,
        type: input.type,
        severity: input.severity ?? "info",
        title: input.title,
        body: input.body,
        recordUrl: input.recordUrl ?? null,
        dueAt: input.dueAt ?? null,
        dedupeKey: input.dedupeKey,
      },
    });
  }

  return prisma.notification.create({
    data: {
      branchId: input.branchId,
      recipientId: input.recipientId,
      type: input.type,
      severity: input.severity ?? "info",
      title: input.title,
      body: input.body,
      recordUrl: input.recordUrl ?? null,
      dueAt: input.dueAt ?? null,
      dedupeKey: null,
    },
  });
}

/**
 * Notify affected owner(s) / branch stakeholders about a record change while:
 * 1. Never notifying the actor who performed the change.
 * 2. Checking each recipient's live capabilities before appending restricted
 *    financial details (COGS / margin).
 */
export async function notifyRecordUpdate(input: NotifyRecordUpdateInput): Promise<number> {
  const candidateIds = new Set<string>();
  for (const id of input.recipientIds ?? []) {
    if (id && id !== input.actorId) candidateIds.add(id);
  }

  if (candidateIds.size === 0 && input.includeBranchAdminsFallback !== false) {
    const admins = await prisma.user.findMany({
      where: {
        isActive: true,
        id: { not: input.actorId },
        OR: [
          { role: "HEAD_ADMIN" },
          { role: "BRANCH_ADMIN", branchId: input.branchId },
        ],
      },
      select: { id: true },
    });
    for (const admin of admins) candidateIds.add(admin.id);
  }

  if (candidateIds.size === 0) return 0;

  const recipients = await prisma.user.findMany({
    where: { id: { in: [...candidateIds] }, isActive: true },
    select: {
      id: true,
      role: true,
      permissionSets: {
        where: { set: { isActive: true } },
        select: { set: { select: { capabilities: { select: { capability: true } } } } },
      },
    },
  });

  const timestampLabel = formatManilaDateTime();
  const baseBody = `${input.recordName}: ${input.changeSummary} · By ${input.actorName} (${timestampLabel})`;
  const requiredCap = input.requiresCostCapability ?? "cost.view";

  let sent = 0;
  for (const user of recipients) {
    const extraCaps = user.permissionSets.flatMap((ps) =>
      ps.set.capabilities.map((c) => c.capability)
    );
    const caps = capabilitySet(user.role, extraCaps);
    const canSeeRestricted = caps.has(requiredCap);
    const body =
      canSeeRestricted && input.costDetailsForAuthorized
        ? `${baseBody} · ${input.costDetailsForAuthorized}`
        : baseBody;

    await createSingleNotification({
      branchId: input.branchId,
      recipientId: user.id,
      type: input.type,
      severity: input.severity ?? "info",
      title: input.recordName,
      body,
      recordUrl: input.recordUrl,
      dueAt: input.dueAt ?? null,
      dedupeKey: input.dedupeKey ?? null,
    });
    sent += 1;
  }

  return sent;
}

/**
 * Resolve branch admin / staff fallback recipients for scheduled deadline alerts.
 */
async function branchFallbackRecipients(branchId: string): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: {
      isActive: true,
      OR: [
        { branchId },
        { role: "HEAD_ADMIN" },
      ],
    },
    select: { id: true, role: true },
  });
  const admins = users.filter((u) => u.role === "HEAD_ADMIN" || u.role === "BRANCH_ADMIN");
  return (admins.length > 0 ? admins : users).map((u) => u.id);
}

/**
 * Idempotently materialize today's deadline/decision notifications across:
 * - Opportunity bidDeadline, closeDate, nextFollowUp
 * - Activity dueDate / nextFollowUp
 * - Accreditation pending review / decision dates
 */
export async function syncDeadlineNotifications(options: {
  branchId?: string | null;
  now?: Date;
} = {}): Promise<number> {
  const now = options.now ?? new Date();
  const today = todayPH();
  const lookaheadEnd = startOfDayPH(addDaysISO(today, 3));
  const lookbackStart = startOfDayPH(addDaysISO(today, -14));
  const branchWhere = options.branchId ? { branchId: options.branchId } : {};

  let created = 0;

  // Fetch status definitions so terminal opportunities don't trigger reminders
  const definitions = await prisma.statusDefinition.findMany({
    where: { isActive: true, type: "opportunity", ...branchWhere },
    select: { branchId: true, name: true, semantic: true, probability: true },
  });
  const defsByBranch = new Map<string, Array<{ name: string; semantic: string | null; probability: number | null }>>();
  for (const def of definitions) {
    const arr = defsByBranch.get(def.branchId) ?? [];
    arr.push(def);
    defsByBranch.set(def.branchId, arr);
  }

  const fallbackCache = new Map<string, string[]>();
  const getFallbacks = async (branchId: string) => {
    const cached = fallbackCache.get(branchId);
    if (cached) return cached;
    const list = await branchFallbackRecipients(branchId);
    fallbackCache.set(branchId, list);
    return list;
  };

  // 1. Opportunities (bidDeadline, closeDate, nextFollowUp)
  const opportunities = await prisma.opportunity.findMany({
    where: {
      ...branchWhere,
      deletedAt: null,
      OR: [
        { bidDeadline: { gte: lookbackStart, lte: lookaheadEnd } },
        { closeDate: { gte: lookbackStart, lte: lookaheadEnd } },
        { nextFollowUp: { gte: lookbackStart, lte: lookaheadEnd } },
      ],
    },
    select: {
      id: true,
      branchId: true,
      status: true,
      ownerId: true,
      bidDeadline: true,
      closeDate: true,
      nextFollowUp: true,
      company: { select: { name: true } },
    },
    take: 150,
  });

  for (const opp of opportunities) {
    const sem = resolveStatusSemantic(opp.status, defsByBranch.get(opp.branchId) ?? []);
    if (sem === "won" || sem === "lost" || sem === "disqualified") continue;

    const recordName = opp.company?.name || "Opportunity";
    const recipients = opp.ownerId ? [opp.ownerId] : await getFallbacks(opp.branchId);
    const checks: Array<{ key: string; label: string; due: Date | null }> = [
      { key: "bid_deadline", label: "Bid deadline", due: opp.bidDeadline },
      { key: "close_date", label: "Expected close date", due: opp.closeDate },
      { key: "follow_up", label: "Opportunity follow-up", due: opp.nextFollowUp },
    ];

    for (const check of checks) {
      if (!check.due) continue;
      const overdue = check.due < startOfDayPH(today);
      const severity: NotificationSeverity = overdue ? "critical" : "warning";
      const dueStr = formatManilaDateTime(check.due);
      for (const recipientId of recipients) {
        await createSingleNotification({
          branchId: opp.branchId,
          recipientId,
          type: `DEADLINE_${check.key.toUpperCase()}`,
          severity,
          title: `${check.label}: ${recordName}`,
          body: `${recordName} — ${check.label} ${overdue ? "is overdue" : "is coming up"} (${dueStr}).`,
          recordUrl: `/opportunities/${opp.id}`,
          dueAt: check.due,
          dedupeKey: `deadline:${check.key}:${opp.id}:${today}`,
        });
        created += 1;
      }
    }
  }

  // 2. Open Activities due
  const activities = await prisma.activity.findMany({
    where: {
      ...branchWhere,
      status: { notIn: ["Completed", "Cancelled"] },
      OR: [
        { dueDate: { gte: lookbackStart, lte: lookaheadEnd } },
        { nextFollowUp: { gte: lookbackStart, lte: lookaheadEnd } },
      ],
    },
    select: {
      id: true,
      branchId: true,
      type: true,
      description: true,
      assigneeId: true,
      performedById: true,
      dueDate: true,
      nextFollowUp: true,
      company: { select: { name: true } },
    },
    take: 150,
  });

  for (const act of activities) {
    const due = act.dueDate ?? act.nextFollowUp;
    if (!due) continue;
    const overdue = due < startOfDayPH(today);
    const label = act.company?.name || act.type;
    const recipients = act.assigneeId
      ? [act.assigneeId]
      : act.performedById
        ? [act.performedById]
        : await getFallbacks(act.branchId);
    for (const recipientId of recipients) {
      await createSingleNotification({
        branchId: act.branchId,
        recipientId,
        type: "ACTIVITY_DUE",
        severity: overdue ? "critical" : "warning",
        title: `Activity due: ${label}`,
        body: `${act.type}${act.description ? ` — ${act.description.slice(0, 90)}` : ""} (${formatManilaDateTime(due)}).`,
        recordUrl: "/activities",
        dueAt: due,
        dedupeKey: `deadline:activity:${act.id}:${today}`,
      });
      created += 1;
    }
  }

  // 3. Pending Accreditations in review
  const staleReviewCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const accreditations = await prisma.accreditation.findMany({
    where: {
      ...branchWhere,
      deletedAt: null,
      status: { in: ["DOCUMENTS_SUBMITTED", "UNDER_REVIEW"] },
      OR: [
        { submittedAt: { lte: staleReviewCutoff } },
        { decisionAt: { gte: lookbackStart, lte: lookaheadEnd } },
      ],
    },
    select: {
      id: true,
      branchId: true,
      status: true,
      submittedAt: true,
      decisionAt: true,
      company: { select: { name: true } },
    },
    take: 100,
  });

  for (const acc of accreditations) {
    const recipients = await getFallbacks(acc.branchId);
    const refDate = acc.decisionAt ?? acc.submittedAt ?? now;
    for (const recipientId of recipients) {
      await createSingleNotification({
        branchId: acc.branchId,
        recipientId,
        type: "ACCREDITATION_DUE",
        severity: "warning",
        title: `Accreditation review: ${acc.company.name}`,
        body: `${acc.company.name} is ${acc.status.replace(/_/g, " ").toLowerCase()} (ref ${formatManilaDateTime(refDate)}).`,
        recordUrl: `/accreditations/${acc.id}`,
        dueAt: refDate,
        dedupeKey: `deadline:accred:${acc.id}:${today}`,
      });
      created += 1;
    }
  }

  // 4. Open Quotations (DRAFT / IN_REVIEW) with ClickUp-style preparation deadline dueDate
  const quotations = await prisma.quotation.findMany({
    where: {
      ...branchWhere,
      deletedAt: null,
      status: { in: ["DRAFT", "IN_REVIEW"] },
      dueDate: { gte: lookbackStart, lte: lookaheadEnd },
    },
    select: {
      id: true,
      branchId: true,
      quoteNumber: true,
      title: true,
      status: true,
      priority: true,
      dueDate: true,
      assigneeId: true,
      ownerId: true,
    },
    take: 150,
  });

  for (const quote of quotations) {
    if (!quote.dueDate) continue;
    const overdue = quote.dueDate < startOfDayPH(today);
    const severity: NotificationSeverity = overdue ? "critical" : "warning";
    const targetRecipient = quote.assigneeId ?? quote.ownerId;
    const recipients = targetRecipient ? [targetRecipient] : await getFallbacks(quote.branchId);
    for (const recipientId of recipients) {
      await createSingleNotification({
        branchId: quote.branchId,
        recipientId,
        type: "DEADLINE_QUOTATION_DUE",
        severity,
        title: `Quotation deadline: ${quote.quoteNumber}`,
        body: `[${quote.priority}] ${quote.quoteNumber} (${quote.title}) ${overdue ? "is overdue" : "is due"} (${formatManilaDateTime(quote.dueDate)}).`,
        recordUrl: `/quotations/${quote.id}`,
        dueAt: quote.dueDate,
        dedupeKey: `deadline:quote:${quote.id}:${today}`,
      });
      created += 1;
    }
  }

  // 5. Unpaid / Partially Paid Invoices nearing or past dueDate
  const invoices = await prisma.invoice.findMany({
    where: {
      ...branchWhere,
      deletedAt: null,
      status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] },
      dueDate: { gte: lookbackStart, lte: lookaheadEnd },
    },
    select: {
      id: true,
      branchId: true,
      invoiceNumber: true,
      projectId: true,
      dueDate: true,
      grossAmount: true,
      amountCollected: true,
      cwtCollected: true,
      company: { select: { name: true } },
    },
    take: 150,
  });

  for (const inv of invoices) {
    if (!inv.dueDate) continue;
    const balance = Number(inv.grossAmount) - Number(inv.amountCollected) - Number(inv.cwtCollected);
    if (balance <= 0.01) continue;
    const overdue = inv.dueDate < startOfDayPH(today);
    const recipients = await getFallbacks(inv.branchId);
    for (const recipientId of recipients) {
      await createSingleNotification({
        branchId: inv.branchId,
        recipientId,
        type: "INVOICE_DUE",
        severity: overdue ? "critical" : "warning",
        title: `Invoice ${overdue ? "overdue" : "due"}: ${inv.invoiceNumber}`,
        body: `${inv.invoiceNumber} (${inv.company.name}) ${overdue ? "is overdue" : "is due"} (${formatManilaDateTime(inv.dueDate)}).`,
        recordUrl: `/projects/billing?projectId=${inv.projectId}`,
        dueAt: inv.dueDate,
        dedupeKey: `deadline:invoice:${inv.id}:${today}`,
      });
      created += 1;
    }
  }

  // 6. Open Purchase Orders nearing or past expectedDelivery
  const purchaseOrders = await prisma.purchaseOrder.findMany({
    where: {
      ...branchWhere,
      deletedAt: null,
      status: { in: ["APPROVED", "ISSUED", "PARTIALLY_RECEIVED"] },
      expectedDelivery: { gte: lookbackStart, lte: lookaheadEnd },
    },
    select: {
      id: true,
      branchId: true,
      poNumber: true,
      title: true,
      expectedDelivery: true,
      vendor: { select: { name: true } },
    },
    take: 150,
  });

  for (const po of purchaseOrders) {
    if (!po.expectedDelivery) continue;
    const overdue = po.expectedDelivery < startOfDayPH(today);
    const recipients = await getFallbacks(po.branchId);
    for (const recipientId of recipients) {
      await createSingleNotification({
        branchId: po.branchId,
        recipientId,
        type: "PO_DELIVERY_DUE",
        severity: overdue ? "critical" : "warning",
        title: `PO delivery ${overdue ? "overdue" : "expected"}: ${po.poNumber}`,
        body: `${po.poNumber} (${po.vendor.name} — ${po.title}) ${overdue ? "passed" : "expects"} delivery (${formatManilaDateTime(po.expectedDelivery)}).`,
        recordUrl: "/purchasing/purchase-orders",
        dueAt: po.expectedDelivery,
        dedupeKey: `deadline:po:${po.id}:${today}`,
      });
      created += 1;
    }
  }

  // 7. Open Engineering Design Requests with dueDate
  const designRequests = await prisma.designRequest.findMany({
    where: {
      ...branchWhere,
      deletedAt: null,
      status: { in: ["OPEN", "IN_PROGRESS", "FOR_REVIEW"] },
      dueDate: { gte: lookbackStart, lte: lookaheadEnd },
    },
    select: {
      id: true,
      branchId: true,
      requestNumber: true,
      title: true,
      priority: true,
      dueDate: true,
      assigneeId: true,
    },
    take: 150,
  });

  for (const dr of designRequests) {
    if (!dr.dueDate) continue;
    const overdue = dr.dueDate < startOfDayPH(today);
    const recipients = dr.assigneeId ? [dr.assigneeId] : await getFallbacks(dr.branchId);
    for (const recipientId of recipients) {
      await createSingleNotification({
        branchId: dr.branchId,
        recipientId,
        type: "DESIGN_REQUEST_DUE",
        severity: overdue ? "critical" : "warning",
        title: `Design due: ${dr.requestNumber}`,
        body: `[${dr.priority}] ${dr.requestNumber} (${dr.title}) ${overdue ? "is overdue" : "is due"} (${formatManilaDateTime(dr.dueDate)}).`,
        recordUrl: "/design/drawings",
        dueAt: dr.dueDate,
        dedupeKey: `deadline:design:${dr.id}:${today}`,
      });
      created += 1;
    }
  }

  // 8. Incomplete Project Schedule WBS Tasks nearing or past dueDate
  const projectTasks = await prisma.projectTask.findMany({
    where: {
      ...branchWhere,
      status: { in: ["NOT_STARTED", "IN_PROGRESS", "BLOCKED"] },
      dueDate: { gte: lookbackStart, lte: lookaheadEnd },
    },
    select: {
      id: true,
      branchId: true,
      phase: true,
      title: true,
      dueDate: true,
      assigneeId: true,
      project: { select: { id: true, projectName: true } },
    },
    take: 150,
  });

  for (const task of projectTasks) {
    if (!task.dueDate) continue;
    const overdue = task.dueDate < startOfDayPH(today);
    const recipients = task.assigneeId ? [task.assigneeId] : await getFallbacks(task.branchId);
    for (const recipientId of recipients) {
      await createSingleNotification({
        branchId: task.branchId,
        recipientId,
        type: "PROJECT_TASK_DUE",
        severity: overdue ? "critical" : "warning",
        title: `Schedule task ${overdue ? "overdue" : "due"}: ${task.project.projectName}`,
        body: `[${task.phase}] ${task.title} ${overdue ? "is overdue" : "is due"} (${formatManilaDateTime(task.dueDate)}).`,
        recordUrl: `/projects/schedule?projectId=${encodeURIComponent(task.project.id)}`,
        dueAt: task.dueDate,
        dedupeKey: `deadline:task:${task.id}:${today}`,
      });
      created += 1;
    }
  }

  return created;
}
