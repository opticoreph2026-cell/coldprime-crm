import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { normalizeCustomFieldValues } from "@/lib/custom-fields";
import { ACTIVITY_STATUSES, DOCUMENT_CATEGORIES } from "@/lib/enums";
import { convertLeadInTransaction } from "@/lib/leads/convert";
import { evaluateWorkflowRules, matchesWorkflowCondition } from "@/lib/workflow-engine";

const state = vi.hoisted(() => ({
  session: null as { user: { id: string } } | null,
  user: null as Record<string, unknown> | null,
  opportunityBranchId: "cebu",
  companyRecord: { id: "comp-cebu", branchId: "cebu", name: "Cebu Hotel Corp" } as Record<string, unknown> | null,
  contactRecord: { id: "cont-cebu", branchId: "cebu" } as Record<string, unknown> | null,
  workflowRules: [] as Record<string, unknown>[],
  createdActivity: null as Record<string, unknown> | null,
  createdDesignRequest: null as Record<string, unknown> | null,
  createdDocument: null as Record<string, unknown> | null,
  milestoneStatusUpdated: null as string | null,
  invoiceRecord: {
    id: "inv-1",
    branchId: "cebu",
    invoiceNumber: "SI-0001",
    status: "ISSUED",
    milestoneId: "ms-1",
    eInvoiceStatus: "NOT_APPLICABLE",
    subtotalNet: 100000,
    vatAmount: 12000,
    grossAmount: 112000,
    cwtExpected: 0,
    amountCollected: 0,
    cwtCollected: 0,
    version: 1,
  } as Record<string, unknown> | null,
  statusDefs: [
    { name: "New Lead", semantic: "open", probability: 10, sortOrder: 10 },
    { name: "Qualified", semantic: "open", probability: 25, sortOrder: 20 },
  ],
  customFieldDefs: [
    { fieldKey: "tr_load", label: "Cooling Load (TR)", fieldType: "number", options: [], required: true },
    { fieldKey: "site_type", label: "Site Type", fieldType: "select", options: ["Commercial", "Industrial"], required: false },
  ],
  savedCustomValue: { id: "cfv-1", values: { tr_load: 120, site_type: "Commercial" } },
  createdOpportunity: null as Record<string, unknown> | null,
}));

vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: vi.fn(async () => ({ allowed: true, remaining: 9, resetAt: Date.now() + 60_000 })),
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(async () => state.session),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async () => state.user),
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
    },
    company: {
      findFirst: vi.fn(async () => state.companyRecord),
    },
    contact: {
      findFirst: vi.fn(async () => state.contactRecord),
    },
    statusDefinition: {
      count: vi.fn(async () => state.statusDefs.length),
      findFirst: vi.fn(async ({ where }: { where: { name: string } }) =>
        state.statusDefs.find((d) => d.name === where.name) ?? null
      ),
      findMany: vi.fn(async () => state.statusDefs),
    },
    opportunity: {
      findFirst: vi.fn(async () => ({ branchId: state.opportunityBranchId })),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.createdOpportunity = {
          id: "opp-new",
          ...data,
          estimatedValue: data.estimatedValue ?? null,
          manualCogs: data.manualCogs ?? null,
          manualTax: data.manualTax ?? null,
          manualDiscount: data.manualDiscount ?? null,
          legacyAmount: data.legacyAmount ?? null,
        };
        return state.createdOpportunity;
      }),
    },
    activity: {
      findUnique: vi.fn(async () => null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.createdActivity = data;
        return data;
      }),
    },
    workflowRule: {
      findMany: vi.fn(async () => state.workflowRules),
      update: vi.fn(async () => ({})),
    },
    customFieldDefinition: {
      findMany: vi.fn(async () => state.customFieldDefs),
    },
    customFieldValue: {
      findUnique: vi.fn(async () => state.savedCustomValue),
      upsert: vi.fn(async ({ create }: { create: { values: unknown } }) => ({
        id: "cfv-1",
        values: create.values,
      })),
    },
    auditLog: {
      create: vi.fn(async () => ({ id: "audit-1" })),
    },
    documentSequence: {
      findUnique: vi.fn(async () => ({ key: "design:DES", prefix: "DES", lastNumber: 1, padWidth: 4 })),
    },
    $queryRaw: vi.fn(async () => [{ prefix: "DES", last_number: 2, pad_width: 4 }]),
    $transaction: vi.fn(async (arg: unknown) => {
      if (typeof arg === "function") {
        const self = await import("@/lib/prisma");
        return (arg as (tx: unknown) => Promise<unknown>)(self.prisma);
      }
      return arg;
    }),
    designRequest: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.createdDesignRequest = { id: "dr-new", ...data, scheduleItems: [] };
        return state.createdDesignRequest;
      }),
    },
    document: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.createdDocument = { id: "doc-new", ...data };
        return state.createdDocument;
      }),
    },
    invoice: {
      findFirst: vi.fn(async () => state.invoiceRecord),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.invoiceRecord = { ...state.invoiceRecord, ...data };
        return state.invoiceRecord;
      }),
      findUniqueOrThrow: vi.fn(async () => state.invoiceRecord),
      count: vi.fn(async () => 0),
    },
    billingMilestone: {
      update: vi.fn(async ({ data }: { data: { status?: string } }) => {
        state.milestoneStatusUpdated = data.status ?? null;
        return { id: "ms-1", status: data.status };
      }),
    },
  },
}));

import { proxy } from "../proxy";
import { POST as postOpportunity } from "../app/api/opportunities/route";
import { GET as getCustomValues, PUT as putCustomValues } from "../app/api/custom-fields/values/route";
import { POST as postDesignRequest } from "../app/api/design-requests/route";
import { POST as postDocument } from "../app/api/documents/route";
import { PUT as putInvoice } from "../app/api/billing/invoices/[id]/route";

function signIn(role: "HEAD_ADMIN" | "BRANCH_ADMIN" | "STAFF" = "STAFF") {
  state.session = { user: { id: "user-1" } };
  state.user = {
    id: "user-1",
    name: "Test User",
    email: "test@example.com",
    role,
    branchId: "cebu",
    activeBranchId: null,
    isActive: true,
    permissionSets: [],
  };
}

beforeEach(() => {
  signIn("STAFF");
  state.createdOpportunity = null;
  state.companyRecord = { id: "comp-cebu", branchId: "cebu", name: "Cebu Hotel Corp" };
  state.contactRecord = { id: "cont-cebu", branchId: "cebu" };
  state.workflowRules = [];
  state.createdActivity = null;
});

describe("custom field normalization", () => {
  const defs = [
    { fieldKey: "tr_load", label: "Cooling Load (TR)", fieldType: "number", options: [], required: true },
    { fieldKey: "target_date", label: "Target Turn-over", fieldType: "date", options: [], required: false },
    { fieldKey: "sector", label: "Sector", fieldType: "select", options: ["Hospital", "Mall"], required: false },
    { fieldKey: "has_bms", label: "Has BMS", fieldType: "checkbox", options: [], required: false },
    { fieldKey: "notes", label: "Site Notes", fieldType: "text", options: [], required: false },
  ];

  it("normalizes numbers, dates, checkboxes, and drops unknown keys", () => {
    const res = normalizeCustomFieldValues(defs, {
      tr_load: "1,250.5",
      target_date: "2026-06-15",
      sector: "Hospital",
      has_bms: true,
      notes: "  Chiller plant  ",
      injected_unknown: "should_not_persist",
    });

    expect(res).toEqual({
      ok: true,
      values: {
        tr_load: 1250.5,
        target_date: "2026-06-15",
        sector: "Hospital",
        has_bms: true,
        notes: "Chiller plant",
      },
    });
  });

  it("rejects missing required fields and invalid select options", () => {
    const missing = normalizeCustomFieldValues(defs, { notes: "ok" });
    expect(missing.ok).toBe(false);

    const badOption = normalizeCustomFieldValues(defs, {
      tr_load: 40,
      sector: "Residential",
    });
    expect(badOption.ok).toBe(false);
  });
});

describe("workflow rule condition matcher", () => {
  it("matches empty condition object unconditionally", () => {
    expect(matchesWorkflowCondition({}, { toStatus: "Won", priority: "High", value: 100 })).toBe(true);
  });

  it("matches toStatus, priority arrays, and minValue thresholds", () => {
    const cond = { toStatus: ["Proposal Sent", "Negotiation"], priority: "High", minValue: 500000 };
    expect(matchesWorkflowCondition(cond, { toStatus: "Proposal Sent", priority: "High", value: 750000 })).toBe(true);
    expect(matchesWorkflowCondition(cond, { toStatus: "Proposal Sent", priority: "Low", value: 750000 })).toBe(false);
    expect(matchesWorkflowCondition(cond, { toStatus: "Proposal Sent", priority: "High", value: 250000 })).toBe(false);
  });
});

describe("runtime API regressions", () => {
  it("accepts blank status on POST /api/opportunities and falls back to branch default", async () => {
    const res = await postOpportunity(
      new Request("http://localhost/api/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "PROJECT_BID",
          status: "",
          priority: "Medium",
        }),
      })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.status).toBe("New Lead");
  });

  it("still rejects genuinely invalid status names on POST /api/opportunities", async () => {
    const res = await postOpportunity(
      new Request("http://localhost/api/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "PROJECT_BID",
          status: "Nonexistent Stage",
        }),
      })
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ error: "Invalid status: Nonexistent Stage" });
  });

  it("reads and validates /api/custom-fields/values within caller branch scope", async () => {
    const getRes = await getCustomValues(
      new Request("http://localhost/api/custom-fields/values?entity=opportunity&recordId=opp-1")
    );
    expect(getRes.status).toBe(200);
    const payload = await getRes.json();
    expect(payload.definitions).toHaveLength(2);
    expect(payload.values).toEqual({ tr_load: 120, site_type: "Commercial" });

    const putRes = await putCustomValues(
      new Request("http://localhost/api/custom-fields/values", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: "opportunity",
          recordId: "opp-1",
          values: { tr_load: "300", site_type: "Industrial" },
        }),
      })
    );
    expect(putRes.status).toBe(200);
  });

  it("allows HEAD_ADMIN in All-Branches mode to inherit branchId from parent company", async () => {
    signIn("HEAD_ADMIN");
    state.user = { ...state.user, branchId: null, activeBranchId: null };
    state.companyRecord = { id: "comp-cebu", branchId: "cebu", name: "Cebu Hotel Corp" };

    const res = await postOpportunity(
      new Request("http://localhost/api/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: "comp-cebu",
          type: "PROJECT_BID",
          status: "New Lead",
          priority: "High",
        }),
      })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.branchId).toBe("cebu");
    expect(body.companyId).toBe("comp-cebu");
  });

  it("rejects mixed-branch parent links in All-Branches mode with 400", async () => {
    signIn("HEAD_ADMIN");
    state.user = { ...state.user, branchId: null, activeBranchId: null };
    state.companyRecord = { id: "comp-cebu", branchId: "cebu", name: "Cebu Hotel Corp" };
    state.contactRecord = { id: "cont-manila", branchId: "manila" };

    const res = await postOpportunity(
      new Request("http://localhost/api/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: "comp-cebu",
          contactId: "cont-manila",
          type: "PROJECT_BID",
          status: "New Lead",
        }),
      })
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "Linked parent records belong to different branches.",
    });
  });

  it("creates workflow follow-up tasks with canonical Open status", async () => {
    state.workflowRules = [
      {
        id: "rule-1",
        name: "Auto Follow-up",
        entity: "opportunity",
        triggerEvent: "STATUS_CHANGE",
        actionType: "CREATE_TASK",
        conditionJson: {},
        actionConfig: { dueOffsetDays: 2 },
        isActive: true,
      },
    ];
    const ran = await evaluateWorkflowRules({
      branchId: "cebu",
      entity: "opportunity",
      recordId: "opp-1",
      recordLabel: "Cebu Hotel Corp",
      recordUrl: "/opportunities/opp-1",
      triggerEvent: "STATUS_CHANGE",
      fromStatus: "New Lead",
      toStatus: "Qualified",
    });
    expect(ran).toBe(1);
    expect(state.createdActivity).toMatchObject({ status: "Open", category: "task" });
    expect(ACTIVITY_STATUSES).toContain(state.createdActivity?.status);
  });

  it("returns 401 JSON for unauthenticated /api/*, 307 redirect for pages, and accepts chunked session cookies", async () => {
    const apiUnauth = await proxy(new NextRequest("https://coldprime-crm.vercel.app/api/companies"));
    expect(apiUnauth.status).toBe(401);
    await expect(apiUnauth.json()).resolves.toMatchObject({ error: "Unauthorized" });

    const pageUnauth = await proxy(new NextRequest("https://coldprime-crm.vercel.app/companies"));
    expect(pageUnauth.status).toBe(307);
    expect(pageUnauth.headers.get("location")).toContain("/login");

    const apiChunked = await proxy(
      new NextRequest("https://coldprime-crm.vercel.app/api/companies", {
        headers: { cookie: "__Secure-authjs.session-token.0=chunk0; __Secure-authjs.session-token.1=chunk1" },
      })
    );
    expect(apiChunked.status).toBe(200);
  });

  it("convertLeadInTransaction defaults ownerId to converting user and links migrated activities to company & contact", async () => {
    const captured: {
      oppData: Record<string, unknown> | null;
      activityData: Record<string, unknown> | null;
    } = { oppData: null, activityData: null };
    const tx = {
      lead: {
        findFirst: vi.fn(async () => ({
          id: "lead-1",
          branchId: "cebu",
          title: "Chiller Retrofit",
          companyId: "comp-1",
          companyName: "Cebu Mall",
          contactId: null,
          contactName: "Juan Dela Cruz",
          email: "juan@cebumall.ph",
          phone: "09171234567",
          source: "Referral",
          type: "PROJECT_BID",
          status: "Qualified",
          priority: "High",
          assignedTo: "Sales Rep",
          notes: "Urgent",
          convertedAt: null,
          convertedOpportunityId: null,
        })),
        update: vi.fn(async () => ({})),
      },
      company: {
        findFirst: vi.fn(async () => ({ id: "comp-1", name: "Cebu Mall" })),
        findMany: vi.fn(async () => []),
      },
      contact: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(async () => ({ id: "cont-1", firstName: "Juan", lastName: "Dela Cruz" })),
      },
      statusDefinition: {
        findFirst: vi.fn(async () => ({ name: "Converted" })),
        findMany: vi.fn(async () => [{ name: "New", semantic: "open", probability: 10, sortOrder: 10 }]),
      },
      opportunity: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          captured.oppData = data;
          return { id: "opp-created", status: "New", type: "PROJECT_BID" };
        }),
      },
      activity: {
        updateMany: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          captured.activityData = data;
          return { count: 2 };
        }),
      },
      auditLog: {
        create: vi.fn(async () => ({})),
      },
      eventOutbox: {
        create: vi.fn(async () => ({})),
      },
    };

    const result = await convertLeadInTransaction(tx as never, {
      leadId: "lead-1",
      branchId: "cebu",
      userId: "user-converter",
      input: { companyId: "comp-1" },
    });

    expect(result.opportunity.id).toBe("opp-created");
    expect(captured.oppData?.ownerId).toBe("user-converter");
    expect(captured.activityData).toEqual({
      opportunityId: "opp-created",
      companyId: "comp-1",
      contactId: "cont-1",
    });
  });

  it("enforces resolveBranchForParents on design-requests & documents across branches", async () => {
    signIn("STAFF");
    state.companyRecord = { id: "comp-manila", branchId: "manila", name: "Manila Corp" };

    const blocked = await postDesignRequest(
      new Request("http://localhost/api/design-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Cross-branch design", companyId: "comp-manila" }),
      })
    );
    expect(blocked.status).toBe(400);

    signIn("HEAD_ADMIN");
    state.user = { ...state.user, branchId: "cebu", activeBranchId: null };
    state.createdDocument = null;
    const docRes = await postDocument(
      new Request("http://localhost/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: DOCUMENT_CATEGORIES[0],
          fileName: "chiller-spec.pdf",
          fileUrl: "https://example.com/chiller-spec.pdf",
          companyId: "comp-manila",
        }),
      })
    );
    expect(docRes.status).toBe(201);
    const docBody = await docRes.json();
    expect(docBody.branchId).toBe("manila");
  });

  it("reverts linked BillingMilestone back to PENDING when invoice is voided", async () => {
    state.milestoneStatusUpdated = null;
    const res = await putInvoice(
      new Request("http://localhost/api/billing/invoices/inv-1", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "VOID" }),
      }),
      { params: Promise.resolve({ id: "inv-1" }) }
    );
    expect(res.status).toBe(200);
    expect(state.milestoneStatusUpdated).toBe("PENDING");
  });
});
