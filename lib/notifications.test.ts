import { describe, expect, it, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({
  users: [] as Array<{
    id: string;
    role: string;
    permissionSets: Array<{ set: { capabilities: Array<{ capability: string }> } }>;
  }>,
  statusDefs: [] as Array<Record<string, unknown>>,
  opps: [] as Array<Record<string, unknown>>,
  activities: [] as Array<Record<string, unknown>>,
  accreditations: [] as Array<Record<string, unknown>>,
  quotations: [] as Array<Record<string, unknown>>,
  invoices: [] as Array<Record<string, unknown>>,
  purchaseOrders: [] as Array<Record<string, unknown>>,
  designRequests: [] as Array<Record<string, unknown>>,
  projectTasks: [] as Array<Record<string, unknown>>,
  projectTaskQuery: null as Record<string, unknown> | null,
  created: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findMany: vi.fn(async ({ where }: { where: { id?: { in?: string[] } } }) => {
        if (where?.id?.in) {
          return state.users.filter((u) => where.id!.in!.includes(u.id));
        }
        return state.users;
      }),
    },
    statusDefinition: { findMany: vi.fn(async () => state.statusDefs) },
    opportunity: { findMany: vi.fn(async () => state.opps) },
    activity: { findMany: vi.fn(async () => state.activities) },
    accreditation: { findMany: vi.fn(async () => state.accreditations) },
    quotation: { findMany: vi.fn(async () => state.quotations) },
    invoice: { findMany: vi.fn(async () => state.invoices) },
    purchaseOrder: { findMany: vi.fn(async () => state.purchaseOrders) },
    designRequest: { findMany: vi.fn(async () => state.designRequests) },
    projectTask: {
      findMany: vi.fn(async (args: Record<string, unknown>) => {
        state.projectTaskQuery = args;
        return state.projectTasks;
      }),
    },
    notification: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.created.push(data);
        return { id: `notif_${state.created.length}`, ...data };
      }),
      upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => {
        state.created.push(create);
        return { id: `notif_${state.created.length}`, ...create };
      }),
    },
  },
}));

import { notifyRecordUpdate, syncDeadlineNotifications } from "./notifications";

describe("notifications FLS and actor exclusion", () => {
  beforeEach(() => {
    state.users = [];
    state.created = [];
  });

  it("excludes the actor and strips cost-restricted details for staff without cost.view", async () => {
    state.users = [
      {
        id: "actor-1",
        role: "HEAD_ADMIN",
        permissionSets: [],
      },
      {
        id: "owner-staff",
        role: "STAFF",
        permissionSets: [],
      },
      {
        id: "manager-admin",
        role: "BRANCH_ADMIN",
        permissionSets: [],
      },
    ];

    const sent = await notifyRecordUpdate({
      branchId: "branch_cebu",
      actorId: "actor-1",
      actorName: "Head Admin",
      recipientIds: ["actor-1", "owner-staff", "manager-admin"],
      type: "OPPORTUNITY_UPDATED",
      recordName: "Cebu Doctors Hospital",
      changeSummary: "Amount updated to ₱1,120,000.00",
      costDetailsForAuthorized: "COGS ₱700,000.00 · Margin 30.00%",
      requiresCostCapability: "cost.view",
      recordUrl: "/opportunities/opp_1",
    });

    expect(sent).toBe(2);
    expect(state.created).toHaveLength(2);
    expect(state.created.every((n) => n.recipientId !== "actor-1")).toBe(true);

    const staffNotif = state.created.find((n) => n.recipientId === "owner-staff");
    const adminNotif = state.created.find((n) => n.recipientId === "manager-admin");

    expect(String(staffNotif?.body)).not.toContain("COGS");
    expect(String(staffNotif?.body)).not.toContain("Margin");
    expect(String(adminNotif?.body)).toContain("COGS ₱700,000.00");
    expect(String(staffNotif?.body)).toContain("PHT");
  });

  it("syncDeadlineNotifications queries BLOCKED ProjectTasks and links with projectId", async () => {
    state.projectTaskQuery = null;
    state.projectTasks = [
      {
        id: "task-1",
        branchId: "branch_cebu",
        phase: "Ducting & Piping",
        title: "Chilled water riser pressure test",
        dueDate: new Date("2026-12-28T09:00:00Z"),
        assigneeId: "eng-1",
        project: { id: "proj-99", projectName: "Ayala Tower HVAC" },
      },
    ];

    const count = await syncDeadlineNotifications({
      branchId: "branch_cebu",
      now: new Date("2026-12-29T01:00:00Z"),
    });

    expect(count).toBe(1);
    expect((state.projectTaskQuery as unknown as { where?: { status?: { in?: string[] } } })?.where?.status?.in).toEqual([
      "NOT_STARTED",
      "IN_PROGRESS",
      "BLOCKED",
    ]);
    expect(state.created[0]?.recordUrl).toBe("/projects/schedule?projectId=proj-99");
  });
});
