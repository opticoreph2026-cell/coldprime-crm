import { describe, expect, it, vi } from "vitest";
import { selectDefaultStatusName, resolveStageByIntent, type StatusLike } from "./status";
import {
  onActivityLogged,
  onAccreditationUpdated,
  onOpportunityOutcome,
  onQuotationStatusChanged,
} from "./sales-automation";
import { isClosingSemantic } from "./enums";

vi.mock("@/lib/notifications", () => ({
  notifyRecordUpdate: vi.fn(async () => 1),
}));

const CANONICAL_DEFS: StatusLike[] = [
  { name: "Accredited", semantic: "won", probability: 100, sortOrder: 0 },
  { name: "On Hold", semantic: "on_hold", probability: 25, sortOrder: 0 },
  { name: "New", semantic: "open", probability: 10, sortOrder: 10 },
  { name: "Contacted", semantic: "open", probability: 20, sortOrder: 20 },
  { name: "Technical Review", semantic: "open", probability: 35, sortOrder: 30 },
  { name: "Quotation Sent", semantic: "open", probability: 55, sortOrder: 40 },
  { name: "Negotiation", semantic: "open", probability: 75, sortOrder: 50 },
  { name: "Won", semantic: "won", probability: 100, sortOrder: 60 },
  { name: "Lost", semantic: "lost", probability: 0, sortOrder: 70 },
];

describe("Sales stage selection & closing guardrails", () => {
  it("never picks won/on_hold as default opening status even if sortOrder is lower", () => {
    expect(selectDefaultStatusName(CANONICAL_DEFS)).toBe("New");
  });

  it("resolves lifecycle intents purely via semantic and probability bands", () => {
    expect(resolveStageByIntent(CANONICAL_DEFS, "new")?.name).toBe("New");
    expect(resolveStageByIntent(CANONICAL_DEFS, "contacted")?.name).toBe("Contacted");
    expect(resolveStageByIntent(CANONICAL_DEFS, "technical_review")?.name).toBe("Technical Review");
    expect(resolveStageByIntent(CANONICAL_DEFS, "quoted")?.name).toBe("Quotation Sent");
    expect(resolveStageByIntent(CANONICAL_DEFS, "negotiation")?.name).toBe("Negotiation");
    expect(resolveStageByIntent(CANONICAL_DEFS, "lost")?.name).toBe("Lost");
    expect(isClosingSemantic("won")).toBe(true);
    expect(isClosingSemantic("open")).toBe(false);
  });
});

function createMockTx(seed?: {
  oppStatus?: string;
  companyStatus?: string;
  quoteStatus?: string;
  quoteFrozen?: boolean;
}) {
  const state = {
    oppStatus: seed?.oppStatus ?? "New",
    oppEstimatedValue: null as string | null,
    oppLastContactDate: null as Date | null,
    companyStatus: seed?.companyStatus ?? "Prospect",
    quoteStatus: seed?.quoteStatus ?? "ACCEPTED",
    quoteFrozen: seed?.quoteFrozen ?? false,
    supersededCount: 0,
    cancelledCount: 0,
    createdProject: null as Record<string, unknown> | null,
    audits: [] as Array<Record<string, unknown>>,
  };

  const sampleQuotes = () => [
    {
      id: "quote-1",
      opportunityId: "opp-1",
      quoteNumber: "CEC0758",
      status: state.quoteStatus,
      currentRevisionNumber: 1,
      updatedAt: new Date("2026-12-27T10:00:00Z"),
      revisions: [
        {
          id: "rev-1",
          revisionNumber: 1,
          isFrozen: state.quoteFrozen,
          grossInclusive: "250000.00",
          discountAmount: "0.00",
          vatAmount: "26785.71",
          internalCost: "150000.00",
        },
      ],
    },
  ];

  const tx = {
    opportunity: {
      findFirst: vi.fn(async () => ({
        id: "opp-1",
        branchId: "branch_cebu",
        status: state.oppStatus,
        ownerId: "user-2",
        estimatedValue: state.oppEstimatedValue,
        lastContactDate: state.oppLastContactDate,
        nextFollowUp: null,
        outcomeReason: null,
        outcomeNotes: null,
        outcomeRecordedAt: null,
        outcomeRecordedById: null,
        company: { name: "Acme Builders" },
      })),
      findMany: vi.fn(async () => [{ ownerId: "user-2", status: state.oppStatus }]),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        if (typeof data.status === "string") state.oppStatus = data.status;
        if (data.estimatedValue !== undefined) state.oppEstimatedValue = String(data.estimatedValue);
        if (data.lastContactDate instanceof Date) state.oppLastContactDate = data.lastContactDate;
        return { id: "opp-1", ...data };
      }),
    },
    lead: {
      findFirst: vi.fn(async () => ({
        id: "lead-1",
        status: "New",
        title: "VRV Inquiry",
        companyName: "Acme Builders",
      })),
      update: vi.fn(async () => ({ id: "lead-1" })),
    },
    company: {
      findFirst: vi.fn(async () => ({
        id: "comp-1",
        name: "Acme Builders",
        status: state.companyStatus,
      })),
      update: vi.fn(async ({ data }: { data: { status: string } }) => {
        state.companyStatus = data.status;
        return { id: "comp-1", status: data.status };
      }),
    },
    quotation: {
      findFirst: vi.fn(async () => ({ id: "quote-1", status: state.quoteStatus })),
      findMany: vi.fn(async () => sampleQuotes()),
      update: vi.fn(async ({ data }: { data: { status?: string } }) => {
        if (data.status) state.quoteStatus = data.status;
        return { id: "quote-1", status: state.quoteStatus };
      }),
      updateMany: vi.fn(async ({ data }: { data: { status: string } }) => {
        if (data.status === "SUPERSEDED") state.supersededCount += 1;
        if (data.status === "CANCELLED") state.cancelledCount += 1;
        return { count: 1 };
      }),
    },
    quotationRevision: {
      findFirst: vi.fn(async () => ({ grossInclusive: "250000.00" })),
      update: vi.fn(async ({ data }: { data: { isFrozen?: boolean } }) => {
        if (typeof data.isFrozen === "boolean") state.quoteFrozen = data.isFrozen;
        return { id: "rev-1", isFrozen: state.quoteFrozen };
      }),
    },
    project: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.createdProject = { id: "proj-1", ...data };
        return { id: "proj-1", projectName: String(data.projectName), status: String(data.status) };
      }),
    },
    statusDefinition: {
      findMany: vi.fn(async ({ where }: { where: { type: string } }) => {
        if (where.type === "lead") {
          return [
            { name: "New", semantic: "open", probability: 10, sortOrder: 10 },
            { name: "Contacted", semantic: "open", probability: 30, sortOrder: 20 },
          ];
        }
        if (where.type === "project") {
          return [{ name: "Approved" }];
        }
        return CANONICAL_DEFS.slice(2);
      }),
      findFirst: vi.fn(async () => ({ name: "Active" })),
    },
    auditLog: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.audits.push(data);
        return data;
      }),
    },
  };

  return { tx: tx as unknown as Parameters<typeof onActivityLogged>[0]["tx"], state };
}

describe("Sales lifecycle automations", () => {
  it("advances New opportunity & lead -> Contacted when an outbound activity is logged", async () => {
    const { tx, state } = createMockTx({ oppStatus: "New" });
    const res = await onActivityLogged({
      tx,
      branchId: "branch_cebu",
      actorId: "user-1",
      activity: {
        category: "call",
        date: new Date("2026-12-21T04:00:00Z"),
        opportunityId: "opp-1",
        leadId: "lead-1",
      },
    });
    expect(res.opportunityAdvancedTo).toBe("Contacted");
    expect(res.leadAdvancedTo).toBe("Contacted");
    expect(state.oppStatus).toBe("Contacted");
    expect(state.oppLastContactDate).toBeInstanceOf(Date);
  });

  it("advances earlier open Opportunity -> Quotation Sent when Quotation is ISSUED", async () => {
    const { tx, state } = createMockTx({ oppStatus: "Contacted" });
    const res = await onQuotationStatusChanged({
      tx,
      branchId: "branch_cebu",
      actorId: "user-1",
      actorName: "Head Admin",
      quotation: {
        id: "quote-1",
        quoteNumber: "CEC0758",
        title: "Chiller Package",
        status: "ISSUED",
        opportunityId: "opp-1",
        companyId: "comp-1",
        currentRevisionNumber: 1,
      },
      previousStatus: "DRAFT",
    });
    expect(res.opportunityUpdated?.to).toBe("Quotation Sent");
    expect(state.oppStatus).toBe("Quotation Sent");
  });

  it("supersedes drafts, closes Opportunity as Won, and promotes Prospect Account on Quotation ACCEPTED", async () => {
    const { tx, state } = createMockTx({ oppStatus: "Quotation Sent", companyStatus: "Prospect" });
    const res = await onQuotationStatusChanged({
      tx,
      branchId: "branch_cebu",
      actorId: "user-1",
      actorName: "Head Admin",
      quotation: {
        id: "quote-1",
        quoteNumber: "CEC0758",
        title: "Chiller Package",
        status: "ACCEPTED",
        opportunityId: "opp-1",
        companyId: "comp-1",
        currentRevisionNumber: 1,
      },
      previousStatus: "ISSUED",
    });
    expect(state.supersededCount).toBe(1);
    expect(res.companyPromoted).toBe(true);
    expect(state.companyStatus).toBe("Active");
    expect(res.opportunityUpdated?.to).toBe("Won");
  });

  it("promotes Prospect account on Accreditation ACCREDITED, returns post-commit notifyQueue, and leaves Inactive accounts untouched", async () => {
    const prospect = createMockTx({ companyStatus: "Prospect" });
    const promoted = await onAccreditationUpdated({
      tx: prospect.tx,
      branchId: "branch_cebu",
      actorId: "user-1",
      actorName: "Admin",
      companyId: "comp-1",
      companyName: "Acme Builders",
      newStatus: "ACCREDITED",
      previousStatus: "UNDER_REVIEW",
    });
    expect(promoted.companyPromoted).toBe(true);
    expect(prospect.state.companyStatus).toBe("Active");
    expect(promoted.notifyQueue).toHaveLength(1);
    expect(promoted.notifyQueue[0]).toMatchObject({
      type: "ACCOUNT_ACCREDITED",
      recipientIds: ["user-2"],
    });

    const inactive = createMockTx({ companyStatus: "Inactive" });
    const skipped = await onAccreditationUpdated({
      tx: inactive.tx,
      branchId: "branch_cebu",
      actorId: "user-1",
      actorName: "Admin",
      companyId: "comp-1",
      companyName: "Acme Builders",
      newStatus: "ACCREDITED",
      previousStatus: "UNDER_REVIEW",
    });
    expect(skipped.companyPromoted).toBe(false);
    expect(inactive.state.companyStatus).toBe("Inactive");
  });

  it("promotes ISSUED quote to ACCEPTED + freezes revision on Won Outcome, creates Project, and cancels on Lost", async () => {
    const wonMock = createMockTx({
      oppStatus: "Won",
      companyStatus: "Prospect",
      quoteStatus: "ISSUED",
      quoteFrozen: false,
    });
    const wonRes = await onOpportunityOutcome({
      tx: wonMock.tx,
      branchId: "branch_cebu",
      actorId: "user-1",
      opportunity: {
        id: "opp-1",
        companyId: "comp-1",
        contactId: "con-1",
        assignedTo: "Engr. Santos",
        source: "Referral",
        type: "PROJECT_BID",
        company: { name: "Acme Builders" },
      },
      semantic: "won",
      createProject: true,
      projectName: "Acme Tower HVAC",
    });
    expect(wonRes.companyPromoted).toBe(true);
    expect(wonMock.state.quoteStatus).toBe("ACCEPTED");
    expect(wonMock.state.quoteFrozen).toBe(true);
    expect(wonMock.state.supersededCount).toBe(1);
    expect(wonMock.state.oppEstimatedValue).toBe("250000.00");
    expect(wonRes.createdProject?.projectName).toBe("Acme Tower HVAC");

    const lostMock = createMockTx({ oppStatus: "Lost" });
    await onOpportunityOutcome({
      tx: lostMock.tx,
      branchId: "branch_cebu",
      actorId: "user-1",
      opportunity: {
        id: "opp-1",
        companyId: "comp-1",
        contactId: null,
        assignedTo: null,
        source: null,
        type: "PROJECT_BID",
      },
      semantic: "lost",
    });
    expect(lostMock.state.cancelledCount).toBe(1);
  });
});
