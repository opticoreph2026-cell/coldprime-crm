import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { resolveStatusSemantic } from "@/lib/status";
import type { StatusLike } from "@/lib/status";
import { ACTIVITY_STATUSES } from "@/lib/enums";
import { runOverdueWorkflowChecks } from "@/lib/workflow-engine";

const ACTIVITY_EVENT = "activity.record";

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function deterministicActivityId(dedupeKey: string): string {
  return `obx_${createHash("sha1").update(dedupeKey).digest("hex").slice(0, 24)}`;
}

interface OutboxClient {
  statusDefinition: {
    findMany(args: Record<string, unknown>): Promise<Array<{
      branchId: string;
      type: string;
      name: string;
      semantic: string | null;
      probability: number | null;
    }>>;
  };
  lead: {
    findMany(args: Record<string, unknown>): Promise<Array<{
      id: string;
      branchId: string;
      status: string;
      companyId: string | null;
      companyName: string | null;
      contactName: string | null;
      assignedTo: string | null;
    }>>;
  };
  opportunity: {
    findMany(args: Record<string, unknown>): Promise<Array<{
      id: string;
      branchId: string;
      status: string;
      companyId: string | null;
      bidDeadline: Date | null;
      ownerId: string | null;
      assignedTo: string | null;
    }>>;
  };
  eventOutbox: {
    upsert(args: Record<string, unknown>): Promise<unknown>;
    findMany(args: Record<string, unknown>): Promise<Array<{
      id: string;
      branchId: string;
      eventType: string;
      payload: unknown;
      dedupeKey: string;
      status: string;
    }>>;
    update(args: Record<string, unknown>): Promise<unknown>;
  };
  activity: {
    findUnique(args: Record<string, unknown>): Promise<{ id: string } | null>;
    create(args: Record<string, unknown>): Promise<unknown>;
  };
  auditLog: {
    create(args: Record<string, unknown>): Promise<unknown>;
  };
}

export interface OutboxCycleOptions {
  now?: Date;
  client?: unknown;
  staleLeadDays?: number;
  bidReminderDays?: number;
  batchSize?: number;
}

export interface OutboxCycleResult {
  scheduledLeadTasks: number;
  scheduledBidReminders: number;
  published: number;
  activitiesCreated: number;
}

/**
 * Schedule idempotent deal-spine outbox events:
 *  - stale lead tasks: open inquiries not updated within the configured window
 *  - bid-deadline reminders: open opportunities with a deadline in the window
 */
export async function scheduleDealSpineEvents(
  options: OutboxCycleOptions = {}
): Promise<{ scheduledLeadTasks: number; scheduledBidReminders: number }> {
  const client = (options.client ?? prisma) as OutboxClient;
  const now = options.now ?? new Date();
  const staleLeadDays = options.staleLeadDays ?? envInt("STALE_LEAD_DAYS", 7);
  const bidReminderDays = options.bidReminderDays ?? envInt("BID_DEADLINE_REMINDER_DAYS", 7);
  const staleCutoff = new Date(now.getTime() - staleLeadDays * 24 * 60 * 60 * 1000);
  const bidWindowEnd = new Date(now.getTime() + bidReminderDays * 24 * 60 * 60 * 1000);

  const definitions = await client.statusDefinition.findMany({
    where: { isActive: true, type: { in: ["lead", "opportunity"] } },
    select: { branchId: true, type: true, name: true, semantic: true, probability: true },
  });
  const defsByBranchType = new Map<string, StatusLike[]>();
  for (const def of definitions) {
    const key = `${def.branchId}:${def.type}`;
    const list = defsByBranchType.get(key) ?? [];
    list.push(def);
    defsByBranchType.set(key, list);
  }

  let scheduledLeadTasks = 0;
  const leads = await client.lead.findMany({
    where: { deletedAt: null, convertedAt: null, updatedAt: { lt: staleCutoff } },
    select: {
      id: true,
      branchId: true,
      status: true,
      companyId: true,
      companyName: true,
      contactName: true,
      assignedTo: true,
    },
    take: 200,
  });
  for (const lead of leads) {
    const defs = defsByBranchType.get(`${lead.branchId}:lead`) ?? [];
    if (resolveStatusSemantic(lead.status, defs) !== "open") continue;
    const dedupeKey = `lead:${lead.id}:stale:${dateKey(now)}`;
    const label = lead.companyName || lead.contactName || "Lead";
    await client.eventOutbox.upsert({
      where: { dedupeKey },
      update: {},
      create: {
        branchId: lead.branchId,
        eventType: ACTIVITY_EVENT,
        payload: {
          kind: "stale_lead",
          leadId: lead.id,
          companyId: lead.companyId,
          branchId: lead.branchId,
          label,
          assignedTo: lead.assignedTo,
          staleLeadDays,
        },
        dedupeKey,
        status: "pending",
      },
    });
    scheduledLeadTasks++;
  }

  let scheduledBidReminders = 0;
  const opportunities = await client.opportunity.findMany({
    where: {
      deletedAt: null,
      bidDeadline: { gte: now, lte: bidWindowEnd },
    },
    select: {
      id: true,
      branchId: true,
      status: true,
      companyId: true,
      bidDeadline: true,
      ownerId: true,
      assignedTo: true,
    },
    take: 200,
  });
  for (const opportunity of opportunities) {
    const defs = defsByBranchType.get(`${opportunity.branchId}:opportunity`) ?? [];
    if (resolveStatusSemantic(opportunity.status, defs) !== "open") continue;
    if (!opportunity.bidDeadline) continue;
    const dedupeKey = `opportunity:${opportunity.id}:bid_deadline:${dateKey(opportunity.bidDeadline)}`;
    await client.eventOutbox.upsert({
      where: { dedupeKey },
      update: {},
      create: {
        branchId: opportunity.branchId,
        eventType: ACTIVITY_EVENT,
        payload: {
          kind: "bid_deadline",
          opportunityId: opportunity.id,
          companyId: opportunity.companyId,
          branchId: opportunity.branchId,
          deadline: opportunity.bidDeadline.toISOString(),
          assigneeId: opportunity.ownerId,
          assignedTo: opportunity.assignedTo,
        },
        dedupeKey,
        status: "pending",
      },
    });
    scheduledBidReminders++;
  }

  return { scheduledLeadTasks, scheduledBidReminders };
}

/**
 * Process pending outbox events. Activity events materialize as tasks with a
 * deterministic id derived from the event dedupeKey, so a re-run can never
 * create duplicates.
 */
export async function processPendingOutboxEvents(
  options: OutboxCycleOptions = {}
): Promise<{ published: number; activitiesCreated: number }> {
  const client = (options.client ?? prisma) as OutboxClient;
  const batchSize = options.batchSize ?? 100;
  const pending = await client.eventOutbox.findMany({
    where: { status: "pending" },
    orderBy: { createdAt: "asc" },
    take: batchSize,
  });

  let published = 0;
  let activitiesCreated = 0;

  for (const event of pending) {
    try {
      if (event.eventType === ACTIVITY_EVENT || event.eventType === "lead.converted") {
        const payload = (event.payload || {}) as Record<string, unknown>;
        const activityId = deterministicActivityId(event.dedupeKey);
        const existing = await client.activity.findUnique({
          where: { id: activityId },
          select: { id: true },
        });
        if (!existing) {
          const isConvertedEvent = event.eventType === "lead.converted";
          const dueDate = payload.deadline
            ? new Date(String(payload.deadline))
            : isConvertedEvent
              ? new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
              : new Date();
          const kind = isConvertedEvent ? "lead_converted" : String(payload.kind || "task");
          const isStaleLead = kind === "stale_lead";
          const description = isConvertedEvent
            ? "Initial discovery & site qualification for converted Opportunity"
            : isStaleLead
              ? `Follow up stale lead: ${String(payload.label || "Lead")}`
              : `Bid deadline reminder${payload.deadline ? ` (${dateKey(new Date(String(payload.deadline)))})` : ""}`;
          await client.activity.create({
            data: {
              id: activityId,
              branchId: event.branchId,
              companyId: payload.companyId ? String(payload.companyId) : null,
              opportunityId: payload.opportunityId ? String(payload.opportunityId) : null,
              leadId: payload.leadId ? String(payload.leadId) : null,
              type: "Task",
              category: "task",
              // Task workflow statuses are the fixed Activity task states, not
              // the branch-configurable "activity" type list.
              status: ACTIVITY_STATUSES[0],
              date: dueDate,
              dueDate,
              allDay: false,
              assigneeId: payload.assigneeId ? String(payload.assigneeId) : null,
              performedBy: payload.assignedTo ? String(payload.assignedTo) : null,
              description,
              notes: `Generated by outbox consumer (${kind})`,
            },
          });
          activitiesCreated++;
        }
      }

      await client.eventOutbox.update({
        where: { id: event.id },
        data: { status: "published", publishedAt: new Date() },
      });
      await client.auditLog.create({
        data: {
          branchId: event.branchId,
          action: "OUTBOX_PUBLISH",
          entity: "EventOutbox",
          entityId: event.id,
          details: {
            eventType: event.eventType,
            dedupeKey: event.dedupeKey,
            consumer:
              event.eventType === ACTIVITY_EVENT || event.eventType === "lead.converted"
                ? event.eventType
                : "generic",
          },
        },
      });
      published++;
    } catch (error) {
      await client.eventOutbox.update({
        where: { id: event.id },
        data: { status: "failed" },
      });
      console.error(`Outbox consumer failed for ${event.id}:`, error);
    }
  }

  return { published, activitiesCreated };
}

/** One full cron cycle: schedule deal-spine events, consume the queue, and run OVERDUE workflow rules. */
export async function runOutboxCycle(
  options: OutboxCycleOptions = {}
): Promise<OutboxCycleResult> {
  const scheduled = await scheduleDealSpineEvents(options);
  const processed = await processPendingOutboxEvents(options);
  if (!options.client) {
    await runOverdueWorkflowChecks(options.now);
  }
  return {
    ...scheduled,
    ...processed,
  };
}
