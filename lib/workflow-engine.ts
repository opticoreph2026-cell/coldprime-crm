import crypto from "node:crypto";
import { Prisma } from "@/lib/prisma/client/client";
import { prisma } from "@/lib/prisma";
import { todayPH } from "@/lib/dates";
import { createSingleNotification, formatManilaDateTime } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";

export type WorkflowEntity =
  | "opportunity"
  | "lead"
  | "quotation"
  | "project"
  | "invoice"
  | "service_ticket";

export type WorkflowTriggerEvent = "STATUS_CHANGE" | "CREATED" | "OVERDUE";

export interface WorkflowTriggerContext {
  branchId: string;
  entity: WorkflowEntity;
  triggerEvent: WorkflowTriggerEvent;
  recordId: string;
  recordLabel: string;
  recordUrl: string;
  actorId?: string | null;
  actorName?: string | null;
  fromStatus?: string | null;
  toStatus?: string | null;
  priority?: string | null;
  value?: number | null;
  companyId?: string | null;
  opportunityId?: string | null;
  leadId?: string | null;
  projectId?: string | null;
  assigneeId?: string | null;
  assignedTo?: string | null;
  dueDate?: Date | null;
}

export interface WorkflowRuleConditionInput {
  toStatus?: string | string[];
  fromStatus?: string | string[];
  priority?: string | string[];
  minValue?: number;
}

function normalizeText(v: unknown): string {
  return String(v ?? "").trim().toLowerCase();
}

function matchesScalarOrList(expected: unknown, actual: string | null | undefined): boolean {
  if (expected === undefined || expected === null || expected === "") return true;
  const act = normalizeText(actual);
  if (Array.isArray(expected)) {
    if (expected.length === 0) return true;
    return expected.some((item) => normalizeText(item) === act);
  }
  return normalizeText(expected) === act;
}

/** Pure predicate used by both the runtime workflow engine and unit tests. */
export function matchesWorkflowCondition(
  conditionJson: unknown,
  ctx: Pick<WorkflowTriggerContext, "fromStatus" | "toStatus" | "priority" | "value">
): boolean {
  if (!conditionJson || typeof conditionJson !== "object" || Array.isArray(conditionJson)) {
    return true;
  }
  const cond = conditionJson as WorkflowRuleConditionInput;
  if (!matchesScalarOrList(cond.toStatus, ctx.toStatus)) return false;
  if (!matchesScalarOrList(cond.fromStatus, ctx.fromStatus)) return false;
  if (!matchesScalarOrList(cond.priority, ctx.priority)) return false;
  if (cond.minValue !== undefined && Number.isFinite(Number(cond.minValue))) {
    if ((ctx.value ?? 0) < Number(cond.minValue)) return false;
  }
  return true;
}

function deterministicWorkflowActivityId(key: string): string {
  const hash = crypto.createHash("sha256").update(key).digest("hex").slice(0, 20);
  return `wf-${hash}`;
}

/**
 * Evaluate active branch `WorkflowRule` definitions matching `(entity, triggerEvent)`
 * and execute their configured action (`NOTIFY_MANAGERS`, `CREATE_TASK`,
 * `PROMOTE_COMPANY`, or `WEBHOOK_OUTBOX`).
 */
export async function evaluateWorkflowRules(ctx: WorkflowTriggerContext): Promise<number> {
  const rules = await prisma.workflowRule.findMany({
    where: {
      branchId: ctx.branchId,
      entity: ctx.entity,
      triggerEvent: ctx.triggerEvent,
      isActive: true,
    },
  });

  if (rules.length === 0) return 0;

  const dayBucket = todayPH();
  let executed = 0;

  for (const rule of rules) {
    if (!matchesWorkflowCondition(rule.conditionJson, ctx)) continue;

    const actionConfig =
      rule.actionConfig && typeof rule.actionConfig === "object" && !Array.isArray(rule.actionConfig)
        ? (rule.actionConfig as Record<string, unknown>)
        : {};

    const eventDedupeScope =
      ctx.triggerEvent === "STATUS_CHANGE"
        ? `${dayBucket}:${ctx.fromStatus ?? ""}->${ctx.toStatus ?? ""}`
        : dayBucket;

    if (rule.actionType === "NOTIFY_MANAGERS") {
      const admins = await prisma.user.findMany({
        where: {
          isActive: true,
          AND: [
            { OR: [{ branchId: ctx.branchId }, { branchId: null }] },
            {
              OR: [
                { role: "HEAD_ADMIN" },
                { role: "BRANCH_ADMIN", branchId: ctx.branchId },
              ],
            },
          ],
        },
        select: { id: true },
      });

      const recipientIds = admins
        .map((u) => u.id)
        .filter((id) => !ctx.actorId || id !== ctx.actorId);
      const targetIds = recipientIds.length > 0 ? recipientIds : ctx.assigneeId ? [ctx.assigneeId] : [];

      const summary =
        ctx.triggerEvent === "STATUS_CHANGE"
          ? `${ctx.recordLabel} changed status from "${ctx.fromStatus ?? "—"}" to "${ctx.toStatus ?? "—"}"`
          : ctx.triggerEvent === "OVERDUE"
            ? `${ctx.recordLabel} has an overdue deadline${ctx.dueDate ? ` (${formatManilaDateTime(ctx.dueDate)})` : ""}`
            : `${ctx.recordLabel} was created`;

      for (const recipientId of targetIds) {
        await createSingleNotification({
          branchId: ctx.branchId,
          recipientId,
          type: `WORKFLOW_${rule.entity.toUpperCase()}`,
          severity: ctx.triggerEvent === "OVERDUE" ? "critical" : "warning",
          title: `Workflow: ${rule.name}`,
          body: `${summary}${ctx.actorName ? ` · Actor: ${ctx.actorName}` : ""} · ${formatManilaDateTime()}`,
          recordUrl: ctx.recordUrl,
          dueAt: ctx.dueDate ?? null,
          dedupeKey: `wf:notify:${rule.id}:${ctx.entity}:${ctx.recordId}:${eventDedupeScope}`,
        });
      }
    } else if (rule.actionType === "CREATE_TASK") {
      const taskKey = `wf:task:${rule.id}:${ctx.entity}:${ctx.recordId}:${eventDedupeScope}`;
      const activityId = deterministicWorkflowActivityId(taskKey);
      const existingActivity = await prisma.activity.findUnique({
        where: { id: activityId },
        select: { id: true },
      });
      if (!existingActivity) {
        const dueOffsetDays =
          typeof actionConfig.dueOffsetDays === "number" && Number.isFinite(actionConfig.dueOffsetDays)
            ? actionConfig.dueOffsetDays
            : 2;
        const taskDueDate = new Date(Date.now() + dueOffsetDays * 24 * 60 * 60 * 1000);
        const taskDesc =
          typeof actionConfig.taskTitle === "string" && actionConfig.taskTitle.trim()
            ? actionConfig.taskTitle.trim()
            : `[Automation: ${rule.name}] Follow up on ${ctx.recordLabel}`;
        await prisma.activity.create({
          data: {
            id: activityId,
            branchId: ctx.branchId,
            companyId: ctx.companyId ?? null,
            opportunityId: ctx.opportunityId ?? (ctx.entity === "opportunity" ? ctx.recordId : null),
            leadId: ctx.leadId ?? (ctx.entity === "lead" ? ctx.recordId : null),
            projectId: ctx.projectId ?? (ctx.entity === "project" ? ctx.recordId : null),
            type: "Task",
            category: "task",
            status: "Not Started",
            date: taskDueDate,
            dueDate: taskDueDate,
            allDay: false,
            assigneeId: ctx.assigneeId ?? null,
            performedBy: ctx.assignedTo ?? null,
            description: taskDesc,
            notes: `Created automatically by workflow rule "${rule.name}" (${ctx.triggerEvent}).`,
          },
        });
      }
    } else if (rule.actionType === "PROMOTE_COMPANY" && ctx.companyId) {
      const company = await prisma.company.findFirst({
        where: { id: ctx.companyId, branchId: ctx.branchId, deletedAt: null },
        select: { id: true, status: true },
      });
      if (company && company.status !== "Active") {
        await prisma.company.update({
          where: { id: company.id },
          data: { status: "Active", version: { increment: 1 } },
        });
      }
    } else if (rule.actionType === "WEBHOOK_OUTBOX") {
      const dedupeKey = `wf:webhook:${rule.id}:${ctx.entity}:${ctx.recordId}:${eventDedupeScope}`;
      await prisma.eventOutbox.upsert({
        where: { dedupeKey },
        update: {},
        create: {
          branchId: ctx.branchId,
          eventType: "workflow.webhook",
          dedupeKey,
          status: "pending",
          payload: {
            ruleId: rule.id,
            ruleName: rule.name,
            entity: ctx.entity,
            triggerEvent: ctx.triggerEvent,
            recordId: ctx.recordId,
            recordLabel: ctx.recordLabel,
            recordUrl: ctx.recordUrl,
            fromStatus: ctx.fromStatus ?? null,
            toStatus: ctx.toStatus ?? null,
            companyId: ctx.companyId ?? null,
            webhookUrl: typeof actionConfig.webhookUrl === "string" ? actionConfig.webhookUrl : null,
          } as unknown as Prisma.InputJsonValue,
        },
      });
    }

    await prisma.workflowRule.update({
      where: { id: rule.id },
      data: { lastTriggeredAt: new Date() },
    });

    await logAudit({
      ...(ctx.actorId ? { userId: ctx.actorId } : {}),
      branchId: ctx.branchId,
      action: "WORKFLOW_TRIGGERED",
      entity: ctx.entity,
      entityId: ctx.recordId,
      details: {
        ruleId: rule.id,
        ruleName: rule.name,
        triggerEvent: ctx.triggerEvent,
        actionType: rule.actionType,
        fromStatus: ctx.fromStatus ?? null,
        toStatus: ctx.toStatus ?? null,
      },
    });

    executed++;
  }

  return executed;
}

/** Non-throwing wrapper so mutation endpoints never fail due to a custom rule config. */
export async function triggerWorkflowsSafe(ctx: WorkflowTriggerContext): Promise<number> {
  try {
    return await evaluateWorkflowRules(ctx);
  } catch (err) {
    console.error("Workflow rule evaluation error:", err);
    return 0;
  }
}

/**
 * Evaluate active `OVERDUE` rules across Opportunity, Quotation, Project,
 * Invoice, and ServiceTicket during cron/outbox runs.
 */
export async function runOverdueWorkflowChecks(now: Date = new Date()): Promise<number> {
  const activeOverdueRules = await prisma.workflowRule.findMany({
    where: { triggerEvent: "OVERDUE", isActive: true },
    select: { branchId: true, entity: true },
  });
  if (activeOverdueRules.length === 0) return 0;

  const branchEntities = new Set(activeOverdueRules.map((r) => `${r.branchId}:${r.entity}`));
  const branchesByEntity = (entity: WorkflowEntity): string[] =>
    [...branchEntities]
      .filter((k) => k.endsWith(`:${entity}`))
      .map((k) => k.split(":")[0]);

  let count = 0;

  const oppBranches = branchesByEntity("opportunity");
  if (oppBranches.length > 0) {
    const overdueOpps = await prisma.opportunity.findMany({
      where: {
        branchId: { in: oppBranches },
        deletedAt: null,
        OR: [{ bidDeadline: { lt: now } }, { closeDate: { lt: now } }],
      },
      include: { company: { select: { name: true } } },
      take: 100,
    });
    for (const opp of overdueOpps) {
      count += await triggerWorkflowsSafe({
        branchId: opp.branchId,
        entity: "opportunity",
        triggerEvent: "OVERDUE",
        recordId: opp.id,
        recordLabel: opp.company?.name || "Opportunity",
        recordUrl: `/opportunities/${opp.id}`,
        toStatus: opp.status,
        priority: opp.priority,
        value: opp.estimatedValue !== null ? Number(opp.estimatedValue) : null,
        companyId: opp.companyId,
        opportunityId: opp.id,
        assigneeId: opp.ownerId,
        assignedTo: opp.assignedTo,
        dueDate: opp.bidDeadline ?? opp.closeDate,
      });
    }
  }

  const quoteBranches = branchesByEntity("quotation");
  if (quoteBranches.length > 0) {
    const overdueQuotes = await prisma.quotation.findMany({
      where: {
        branchId: { in: quoteBranches },
        deletedAt: null,
        status: { in: ["DRAFT", "IN_REVIEW"] },
        dueDate: { lt: now },
      },
      take: 100,
    });
    for (const q of overdueQuotes) {
      count += await triggerWorkflowsSafe({
        branchId: q.branchId,
        entity: "quotation",
        triggerEvent: "OVERDUE",
        recordId: q.id,
        recordLabel: `${q.quoteNumber} - ${q.title}`,
        recordUrl: `/quotations/${q.id}`,
        toStatus: q.status,
        priority: q.priority,
        companyId: q.companyId,
        opportunityId: q.opportunityId,
        assigneeId: q.assigneeId ?? q.ownerId,
        dueDate: q.dueDate,
      });
    }
  }

  const projBranches = branchesByEntity("project");
  if (projBranches.length > 0) {
    const overdueProjects = await prisma.project.findMany({
      where: {
        branchId: { in: projBranches },
        deletedAt: null,
        status: { notIn: ["Completed", "Cancelled"] },
        targetCompletion: { lt: now },
      },
      take: 100,
    });
    for (const proj of overdueProjects) {
      count += await triggerWorkflowsSafe({
        branchId: proj.branchId,
        entity: "project",
        triggerEvent: "OVERDUE",
        recordId: proj.id,
        recordLabel: proj.projectName,
        recordUrl: `/projects/${proj.id}`,
        toStatus: proj.status,
        companyId: proj.companyId,
        opportunityId: proj.opportunityId,
        projectId: proj.id,
        assignedTo: proj.assignedTo,
        dueDate: proj.targetCompletion,
      });
    }
  }

  const invBranches = branchesByEntity("invoice");
  if (invBranches.length > 0) {
    const overdueInvoices = await prisma.invoice.findMany({
      where: {
        branchId: { in: invBranches },
        deletedAt: null,
        status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] },
        dueDate: { lt: now },
      },
      take: 100,
    });
    for (const inv of overdueInvoices) {
      const balance = Number(inv.grossAmount) - Number(inv.amountCollected) - Number(inv.cwtCollected);
      if (balance <= 0.01) continue;
      count += await triggerWorkflowsSafe({
        branchId: inv.branchId,
        entity: "invoice",
        triggerEvent: "OVERDUE",
        recordId: inv.id,
        recordLabel: `${inv.invoiceNumber}`,
        recordUrl: `/projects/billing?projectId=${inv.projectId}`,
        toStatus: inv.status,
        value: Number(inv.grossAmount),
        companyId: inv.companyId,
        projectId: inv.projectId,
        dueDate: inv.dueDate,
      });
    }
  }

  const srvBranches = branchesByEntity("service_ticket");
  if (srvBranches.length > 0) {
    const slaCutoff = new Date(now.getTime() - 48 * 60 * 60 * 1000);
    const overdueTickets = await prisma.serviceTicket.findMany({
      where: {
        branchId: { in: srvBranches },
        status: { in: ["OPEN", "DISPATCHED", "IN_PROGRESS"] },
        reportedAt: { lt: slaCutoff },
      },
      take: 100,
    });
    for (const ticket of overdueTickets) {
      count += await triggerWorkflowsSafe({
        branchId: ticket.branchId,
        entity: "service_ticket",
        triggerEvent: "OVERDUE",
        recordId: ticket.id,
        recordLabel: `${ticket.ticketNumber} - ${ticket.title}`,
        recordUrl: `/operations/service`,
        toStatus: ticket.status,
        priority: ticket.priority,
        companyId: ticket.companyId,
        projectId: ticket.projectId,
        assignedTo: ticket.assignedTo,
        dueDate: ticket.reportedAt,
      });
    }
  }

  return count;
}
