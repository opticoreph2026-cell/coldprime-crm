import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import {
  processPendingOutboxEvents,
  runOutboxCycle,
  scheduleDealSpineEvents,
} from "./outbox-consumers";
import { ACTIVITY_STATUSES } from "./enums";

type StatusDefRow = {
  branchId: string;
  type: string;
  name: string;
  semantic: string | null;
  probability: number | null;
};

type LeadRow = {
  id: string;
  branchId: string;
  status: string;
  companyId: string | null;
  companyName: string | null;
  contactName: string | null;
  assignedTo: string | null;
};

type OpportunityRow = {
  id: string;
  branchId: string;
  status: string;
  companyId: string | null;
  bidDeadline: Date | null;
  ownerId: string | null;
  assignedTo: string | null;
};

type OutboxRow = {
  id: string;
  branchId: string;
  eventType: string;
  payload: unknown;
  dedupeKey: string;
  status: string;
  createdAt: Date;
  publishedAt?: Date | null;
};

type ActivityRow = Record<string, unknown> & { id: string };

function fakeClient(options: {
  definitions?: StatusDefRow[];
  leads?: LeadRow[];
  opportunities?: OpportunityRow[];
  events?: Array<Partial<OutboxRow> & { dedupeKey: string; eventType: string }>;
  activities?: ActivityRow[];
  failActivityFor?: string;
} = {}) {
  const definitions = options.definitions ?? [];
  const leads = options.leads ?? [];
  const opportunities = options.opportunities ?? [];
  let sequence = 0;
  const outbox = new Map<string, OutboxRow>();
  const outboxById = new Map<string, OutboxRow>();
  for (const event of options.events ?? []) {
    const id = event.id ?? `event_${++sequence}`;
    const row: OutboxRow = {
      id,
      branchId: event.branchId ?? "branch_cebu",
      eventType: event.eventType,
      payload: event.payload ?? {},
      dedupeKey: event.dedupeKey,
      status: event.status ?? "pending",
      createdAt: event.createdAt ?? new Date("2026-12-17T00:00:00.000Z"),
      publishedAt: null,
    };
    outbox.set(row.dedupeKey, row);
    outboxById.set(row.id, row);
  }
  const activities = new Map<string, ActivityRow>();
  for (const activity of options.activities ?? []) activities.set(activity.id, activity);
  const audits: Array<Record<string, unknown>> = [];
  const calls = {
    statusDefinitionFindMany: [] as Array<Record<string, unknown>>,
    leadFindMany: [] as Array<Record<string, unknown>>,
    opportunityFindMany: [] as Array<Record<string, unknown>>,
    outboxUpsert: [] as Array<Record<string, unknown>>,
    outboxFindMany: [] as Array<Record<string, unknown>>,
    activityCreate: [] as Array<Record<string, unknown>>,
    activityFindUnique: [] as Array<Record<string, unknown>>,
  };

  const client = {
    statusDefinition: {
      findMany: async (args: Record<string, unknown>) => {
        calls.statusDefinitionFindMany.push(args);
        return definitions;
      },
    },
    lead: {
      findMany: async (args: Record<string, unknown>) => {
        calls.leadFindMany.push(args);
        return leads;
      },
    },
    opportunity: {
      findMany: async (args: Record<string, unknown>) => {
        calls.opportunityFindMany.push(args);
        return opportunities;
      },
    },
    eventOutbox: {
      upsert: async (args: Record<string, unknown>) => {
        calls.outboxUpsert.push(args);
        const where = args.where as { dedupeKey: string };
        const existing = outbox.get(where.dedupeKey);
        if (existing) return existing;
        const create = args.create as Omit<OutboxRow, "id" | "createdAt" | "status"> & {
          status?: string;
        };
        const row: OutboxRow = {
          ...create,
          id: `event_${++sequence}`,
          status: create.status ?? "pending",
          createdAt: new Date("2026-12-17T00:00:00.000Z"),
          publishedAt: null,
        };
        outbox.set(row.dedupeKey, row);
        outboxById.set(row.id, row);
        return row;
      },
      findMany: async (args: Record<string, unknown>) => {
        calls.outboxFindMany.push(args);
        const where = args.where as { status?: string };
        const take = typeof args.take === "number" ? args.take : 100;
        return [...outboxById.values()]
          .filter((event) => (where.status ? event.status === where.status : true))
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .slice(0, take);
      },
      update: async (args: Record<string, unknown>) => {
        const where = args.where as { id: string };
        const data = args.data as Record<string, unknown>;
        const target = outboxById.get(where.id);
        if (target) {
          if (typeof data.status === "string") target.status = data.status;
          if (data.publishedAt instanceof Date) target.publishedAt = data.publishedAt;
        }
        return target;
      },
    },
    activity: {
      findUnique: async (args: Record<string, unknown>) => {
        calls.activityFindUnique.push(args);
        const where = args.where as { id: string };
        return activities.get(where.id) ?? null;
      },
      create: async (args: Record<string, unknown>) => {
        calls.activityCreate.push(args);
        const data = args.data as ActivityRow;
        if (options.failActivityFor && data.id === options.failActivityFor) {
          throw new Error("injected activity failure");
        }
        activities.set(data.id, data);
        return data;
      },
    },
    auditLog: {
      create: async (args: Record<string, unknown>) => {
        audits.push(args.data as Record<string, unknown>);
        return { id: `audit_${audits.length}` };
      },
    },
  };

  return { client, outbox, outboxById, activities, audits, calls };
}

const DEFS: StatusDefRow[] = [
  { branchId: "branch_cebu", type: "lead", name: "Custom Open", semantic: "open", probability: 20 },
  { branchId: "branch_cebu", type: "lead", name: "Custom Lost", semantic: "lost", probability: 0 },
  { branchId: "branch_cebu", type: "lead", name: "Converted", semantic: "converted", probability: 100 },
  { branchId: "branch_cebu", type: "opportunity", name: "Active Bid", semantic: "open", probability: 40 },
  { branchId: "branch_cebu", type: "opportunity", name: "Custom Win", semantic: "won", probability: 100 },
];

function lead(overrides: Partial<LeadRow> = {}): LeadRow {
  return {
    id: "lead_1",
    branchId: "branch_cebu",
    status: "Custom Open",
    companyId: "co_1",
    companyName: "Cebu Grand Hotel",
    contactName: "Ana Garcia",
    assignedTo: "Ana",
    ...overrides,
  };
}

function opportunity(overrides: Partial<OpportunityRow> = {}): OpportunityRow {
  return {
    id: "opp_1",
    branchId: "branch_cebu",
    status: "Active Bid",
    companyId: "co_1",
    bidDeadline: new Date("2026-12-20T00:00:00.000Z"),
    ownerId: "user_owner",
    assignedTo: "Ana",
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("scheduleDealSpineEvents", () => {
  it("schedules stale-lead tasks only for open inquiries using semantics, not status names", async () => {
    const fake = fakeClient({
      definitions: DEFS,
      leads: [
        lead({ id: "l_open", status: "Custom Open" }),
        lead({ id: "l_lost", status: "Custom Lost" }),
        lead({ id: "l_converted", status: "Converted" }),
        lead({ id: "l_unknown", status: "Unmapped", companyName: null, contactName: null }),
      ],
    });
    const now = new Date("2026-12-17T00:00:00.000Z");
    const result = await scheduleDealSpineEvents({
      client: fake.client,
      now,
      staleLeadDays: 7,
    });

    expect(result).toEqual({ scheduledLeadTasks: 2, scheduledBidReminders: 0 });
    expect(fake.outbox.size).toBe(2);
    expect(fake.outbox.has("lead:l_open:stale:2026-12-17")).toBe(true);
    expect(fake.outbox.has("lead:l_unknown:stale:2026-12-17")).toBe(true);
    expect(fake.outbox.has("lead:l_lost:stale:2026-12-17")).toBe(false);
    expect(fake.outbox.has("lead:l_converted:stale:2026-12-17")).toBe(false);

    const event = fake.outbox.get("lead:l_open:stale:2026-12-17")!;
    expect(event).toMatchObject({
      branchId: "branch_cebu",
      eventType: "activity.record",
      status: "pending",
    });
    expect(event.payload).toEqual({
      kind: "stale_lead",
      leadId: "l_open",
      companyId: "co_1",
      branchId: "branch_cebu",
      label: "Cebu Grand Hotel",
      assignedTo: "Ana",
      staleLeadDays: 7,
    });
    expect(fake.outbox.get("lead:l_unknown:stale:2026-12-17")!.payload).toMatchObject({
      label: "Lead",
    });

    // Query uses the configured stale window
    const leadArgs = fake.calls.leadFindMany[0] as {
      where: { updatedAt: { lt: Date } };
      take: number;
    };
    expect(leadArgs.where.updatedAt.lt).toEqual(new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000));
    expect(leadArgs.take).toBe(200);
    expect(fake.calls.outboxUpsert.every((call) => "update" in call)).toBe(true);
  });

  it("schedules bid reminders for open opportunities with deadlines in the window", async () => {
    const fake = fakeClient({
      definitions: DEFS,
      opportunities: [
        opportunity({ id: "o_open", status: "Active Bid" }),
        opportunity({ id: "o_won", status: "Custom Win" }),
      ],
    });
    const now = new Date("2026-12-17T00:00:00.000Z");
    const result = await scheduleDealSpineEvents({
      client: fake.client,
      now,
      bidReminderDays: 7,
    });

    expect(result).toEqual({ scheduledLeadTasks: 0, scheduledBidReminders: 1 });
    expect(fake.outbox.has("opportunity:o_open:bid_deadline:2026-12-20")).toBe(true);
    expect(fake.outbox.has("opportunity:o_won:bid_deadline:2026-12-20")).toBe(false);

    const event = fake.outbox.get("opportunity:o_open:bid_deadline:2026-12-20")!;
    expect(event.payload).toEqual({
      kind: "bid_deadline",
      opportunityId: "o_open",
      companyId: "co_1",
      branchId: "branch_cebu",
      deadline: "2026-12-20T00:00:00.000Z",
      assigneeId: "user_owner",
      assignedTo: "Ana",
    });

    const oppArgs = fake.calls.opportunityFindMany[0] as {
      where: { bidDeadline: { gte: Date; lte: Date } };
      take: number;
    };
    expect(oppArgs.where.bidDeadline.gte).toEqual(now);
    expect(oppArgs.where.bidDeadline.lte).toEqual(
      new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    );
  });

  it("is idempotent across re-runs (same dedupe keys, no duplicate events)", async () => {
    const fake = fakeClient({
      definitions: DEFS,
      leads: [lead({ id: "l_open" })],
      opportunities: [opportunity({ id: "o_open" })],
    });
    const now = new Date("2026-12-17T00:00:00.000Z");

    await scheduleDealSpineEvents({ client: fake.client, now });
    expect(fake.outbox.size).toBe(2);

    const second = await scheduleDealSpineEvents({ client: fake.client, now });
    expect(second).toEqual({ scheduledLeadTasks: 1, scheduledBidReminders: 1 });
    expect(fake.outbox.size).toBe(2);
    expect(fake.outboxById.size).toBe(2);
    expect(fake.calls.outboxUpsert).toHaveLength(4);
    expect(fake.calls.outboxUpsert.every((call) => JSON.stringify(call.update) === "{}")).toBe(true);
  });
});

describe("processPendingOutboxEvents", () => {
  it("materializes activity events with deterministic ids and marks them published", async () => {
    const staleKey = "lead:l1:stale:2026-12-17";
    const bidKey = "opportunity:o1:bid_deadline:2026-12-20";
    const fake = fakeClient({
      events: [
        {
          eventType: "activity.record",
          dedupeKey: staleKey,
          payload: {
            kind: "stale_lead",
            leadId: "l1",
            companyId: "co_1",
            branchId: "branch_cebu",
            label: "Cebu Grand Hotel",
            assignedTo: "Ana",
          },
        },
        {
          eventType: "activity.record",
          dedupeKey: bidKey,
          payload: {
            kind: "bid_deadline",
            opportunityId: "o1",
            companyId: "co_1",
            branchId: "branch_cebu",
            deadline: "2026-12-20T00:00:00.000Z",
            assigneeId: "user_owner",
            assignedTo: "Ana",
          },
        },
        {
          eventType: "lead.converted",
          dedupeKey: "lead:l9:converted",
          payload: { leadId: "l9" },
        },
      ],
    });

    const result = await processPendingOutboxEvents({ client: fake.client, batchSize: 50 });
    expect(result).toEqual({ published: 3, activitiesCreated: 3 });
    expect(fake.calls.outboxFindMany[0]).toMatchObject({
      where: { status: "pending" },
      take: 50,
      orderBy: { createdAt: "asc" },
    });

    const expectedStaleId = `obx_${createHash("sha1").update(staleKey).digest("hex").slice(0, 24)}`;
    const expectedBidId = `obx_${createHash("sha1").update(bidKey).digest("hex").slice(0, 24)}`;
    const staleActivity = fake.activities.get(expectedStaleId)!;
    expect(staleActivity).toMatchObject({
      id: expectedStaleId,
      branchId: "branch_cebu",
      companyId: "co_1",
      leadId: "l1",
      type: "Task",
      category: "task",
      status: ACTIVITY_STATUSES[0],
      performedBy: "Ana",
      description: "Follow up stale lead: Cebu Grand Hotel",
    });
    expect(staleActivity.dueDate).toBeInstanceOf(Date);

    const bidActivity = fake.activities.get(expectedBidId)!;
    expect(bidActivity).toMatchObject({
      id: expectedBidId,
      opportunityId: "o1",
      companyId: "co_1",
      assigneeId: "user_owner",
      performedBy: "Ana",
      description: "Bid deadline reminder (2026-12-20)",
    });
    expect((bidActivity.dueDate as Date).toISOString()).toBe("2026-12-20T00:00:00.000Z");
    expect((bidActivity.date as Date).toISOString()).toBe("2026-12-20T00:00:00.000Z");

    for (const event of fake.outboxById.values()) {
      expect(event.status).toBe("published");
      expect(event.publishedAt).toBeInstanceOf(Date);
    }
    expect(fake.audits).toHaveLength(3);
    expect(fake.audits[0]).toMatchObject({
      action: "OUTBOX_PUBLISH",
      entity: "EventOutbox",
      details: { eventType: "activity.record", consumer: "activity.record" },
    });
    expect(fake.audits[2]).toMatchObject({
      action: "OUTBOX_PUBLISH",
      details: { eventType: "lead.converted", consumer: "lead.converted" },
    });
  });

  it("does not create duplicate activities when a deterministic activity id already exists", async () => {
    const key = "lead:l1:stale:2026-12-17";
    const id = `obx_${createHash("sha1").update(key).digest("hex").slice(0, 24)}`;
    const fake = fakeClient({
      events: [
        {
          eventType: "activity.record",
          dedupeKey: key,
          payload: { kind: "stale_lead", leadId: "l1", branchId: "branch_cebu", label: "Lead" },
        },
      ],
      activities: [{ id }],
    });

    const result = await processPendingOutboxEvents({ client: fake.client });
    expect(result).toEqual({ published: 1, activitiesCreated: 0 });
    expect(fake.calls.activityCreate).toHaveLength(0);
    expect(fake.outboxById.values().next().value?.status).toBe("published");
  });

  it("marks a failing event as failed and continues processing the rest", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const badKey = "lead:bad:stale:2026-12-17";
    const badId = `obx_${createHash("sha1").update(badKey).digest("hex").slice(0, 24)}`;
    const fake = fakeClient({
      events: [
        {
          eventType: "activity.record",
          dedupeKey: badKey,
          payload: { kind: "stale_lead", leadId: "bad", branchId: "branch_cebu", label: "Bad" },
          createdAt: new Date("2026-12-17T00:00:00.000Z"),
        },
        {
          eventType: "activity.record",
          dedupeKey: "lead:good:stale:2026-12-17",
          payload: { kind: "stale_lead", leadId: "good", branchId: "branch_cebu", label: "Good" },
          createdAt: new Date("2026-12-17T00:01:00.000Z"),
        },
      ],
      failActivityFor: badId,
    });

    const result = await processPendingOutboxEvents({ client: fake.client });
    expect(result).toEqual({ published: 1, activitiesCreated: 1 });
    expect(
      [...fake.outboxById.values()].find((event) => event.dedupeKey === badKey)?.status
    ).toBe("failed");
    expect(
      [...fake.outboxById.values()].find((event) => event.dedupeKey === "lead:good:stale:2026-12-17")
        ?.status
    ).toBe("published");
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});

describe("runOutboxCycle", () => {
  it("schedules and consumes in one cycle", async () => {
    const fake = fakeClient({
      definitions: DEFS,
      leads: [lead({ id: "l_open" })],
    });
    const result = await runOutboxCycle({
      client: fake.client,
      now: new Date("2026-12-17T00:00:00.000Z"),
    });
    expect(result).toEqual({
      scheduledLeadTasks: 1,
      scheduledBidReminders: 0,
      published: 1,
      activitiesCreated: 1,
    });
    expect(fake.activities.size).toBe(1);
  });
});
