import { beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeCustomFieldValues } from "@/lib/custom-fields";
import { matchesWorkflowCondition } from "@/lib/workflow-engine";

const state = vi.hoisted(() => ({
  session: null as { user: { id: string } } | null,
  user: null as Record<string, unknown> | null,
  opportunityBranchId: "cebu",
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
    workflowRule: {
      findMany: vi.fn(async () => []),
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
  },
}));

import { POST as postOpportunity } from "../app/api/opportunities/route";
import { GET as getCustomValues, PUT as putCustomValues } from "../app/api/custom-fields/values/route";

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
});
