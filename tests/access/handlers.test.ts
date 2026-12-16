import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  session: null as { user: { id: string } } | null,
  user: null as Record<string, unknown> | null,
  companies: [] as unknown[],
  vendors: [] as unknown[],
  users: [] as unknown[],
  permissionSets: [] as unknown[],
  createPermissionSet: null as Record<string, unknown> | null,
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(async () => state.session),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async () => state.user),
      findMany: vi.fn(async () => state.users),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    company: {
      findMany: vi.fn(async () => state.companies),
      count: vi.fn(async () => state.companies.length),
      create: vi.fn(),
    },
    vendor: {
      findMany: vi.fn(async () => state.vendors),
      count: vi.fn(async () => state.vendors.length),
      create: vi.fn(),
    },
    permissionSet: {
      findMany: vi.fn(async () => state.permissionSets),
      findUnique: vi.fn(async () => null),
      create: vi.fn(async () => state.createPermissionSet),
    },
    auditLog: {
      create: vi.fn(async () => ({ id: "audit-1" })),
    },
  },
}));

import { GET as getCompanies } from "../../app/api/companies/route";
import { GET as getUsers } from "../../app/api/users/route";
import { GET as getVendors } from "../../app/api/vendors/route";
import {
  GET as getPermissionSets,
  POST as postPermissionSet,
} from "../../app/api/permission-sets/route";

function signIn(options: {
  role: "HEAD_ADMIN" | "BRANCH_ADMIN" | "STAFF";
  branchId?: string | null;
  activeBranchId?: string | null;
  sets?: { id: string; name: string; capabilities: string[] }[];
}) {
  const userId = "user-1";
  state.session = { user: { id: userId } };
  state.user = {
    id: userId,
    name: "Test User",
    email: "test@example.com",
    role: options.role,
    branchId: options.branchId ?? "cebu",
    activeBranchId: options.activeBranchId ?? null,
    isActive: true,
    permissionSets: (options.sets ?? []).map((set) => ({
      set: {
        id: set.id,
        name: set.name,
        capabilities: set.capabilities.map((capability) => ({ capability })),
      },
    })),
  };
}

function signOut() {
  state.session = null;
  state.user = null;
}

function request(url: string, init?: RequestInit) {
  return new Request(`http://localhost${url}`, init);
}

beforeEach(() => {
  signOut();
  state.companies = [];
  state.vendors = [];
  state.users = [];
  state.permissionSets = [];
  state.createPermissionSet = null;
});

describe("handler access enforcement", () => {
  it("returns 401 when there is no session", async () => {
    const response = await getCompanies(request("/api/companies"));
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
  });

  it("returns 403 when the viewer lacks the route capability", async () => {
    signIn({ role: "STAFF" });
    const response = await getUsers(request("/api/users"));
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "Forbidden" });
  });

  it("allows the route when a permission set grants the capability", async () => {
    signIn({
      role: "STAFF",
      sets: [
        {
          id: "set-support",
          name: "User Support",
          capabilities: ["users.manage"],
        },
      ],
    });

    const response = await getUsers(request("/api/users"));
    expect(response.status).toBe(200);
  });

  it("pins non-head users to their own branch", async () => {
    signIn({ role: "STAFF", branchId: "cebu" });
    state.companies = [{ id: "c1", name: "Cebu HVAC" }];

    const response = await getCompanies(request("/api/companies?search=hvac"));
    expect(response.status).toBe(200);

    const { prisma } = await import("@/lib/prisma");
    const where = vi.mocked(prisma.company.findMany).mock.calls[0][0]?.where;
    expect(where).toMatchObject({ branchId: "cebu", deletedAt: null });
  });

  it("lets HEAD_ADMIN read all branches only when no active branch is selected", async () => {
    signIn({ role: "HEAD_ADMIN", branchId: "cebu", activeBranchId: null });
    await getCompanies(request("/api/companies"));

    const { prisma } = await import("@/lib/prisma");
    const allBranchesWhere = vi.mocked(prisma.company.findMany).mock.calls[0][0]?.where;
    expect(allBranchesWhere).not.toHaveProperty("branchId");

    signIn({ role: "HEAD_ADMIN", branchId: "cebu", activeBranchId: "manila" });
    await getCompanies(request("/api/companies"));

    const pinnedWhere = vi.mocked(prisma.company.findMany).mock.calls[1][0]?.where;
    expect(pinnedWhere).toMatchObject({ branchId: "manila" });
  });

  it("ignores unknown filter values instead of trusting them in the query", async () => {
    signIn({ role: "STAFF", branchId: "cebu" });
    const response = await getCompanies(
      request("/api/companies?type=NOT_A_TYPE&accreditation=NOT_A_STATUS&sortBy=passwordHash")
    );
    expect(response.status).toBe(200);

    const { prisma } = await import("@/lib/prisma");
    const where = vi.mocked(prisma.company.findMany).mock.calls[0][0]?.where as Record<string, unknown>;
    expect(where.type).toBeUndefined();
    expect(where.accreditationStatus).toBeUndefined();
    expect(where.sortBy).toBeUndefined();
  });

  it("blocks branch admins from creating globally scoped permission sets", async () => {
    signIn({ role: "BRANCH_ADMIN" });
    const response = await postPermissionSet(
      request("/api/permission-sets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Escalated", capabilities: ["users.manage"] }),
      })
    );
    expect(response.status).toBe(403);
  });

  it("allows HEAD_ADMIN to create a permission set and audits it", async () => {
    signIn({ role: "HEAD_ADMIN" });
    state.createPermissionSet = {
      id: "set-1",
      name: "Cost Reviewers",
      description: null,
      isActive: true,
      createdAt: new Date("2026-12-16T00:00:00Z"),
      updatedAt: new Date("2026-12-16T00:00:00Z"),
      capabilities: [{ capability: "cost.view" }],
      _count: { users: 0 },
    };

    const response = await postPermissionSet(
      request("/api/permission-sets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Cost Reviewers",
          capabilities: ["cost.view"],
        }),
      })
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      id: "set-1",
      capabilities: ["cost.view"],
    });

    const { prisma } = await import("@/lib/prisma");
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it("rejects unknown capability names on permission-set writes", async () => {
    signIn({ role: "HEAD_ADMIN" });
    const response = await postPermissionSet(
      request("/api/permission-sets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Bad Set",
          capabilities: ["cost.view", "not.a.capability"],
        }),
      })
    );
    expect(response.status).toBe(400);
  });

  it("returns 403 for authenticated staff reading permission sets", async () => {
    signIn({ role: "STAFF" });
    const response = await getPermissionSets(request("/api/permission-sets"));
    expect(response.status).toBe(403);
  });
});

describe("field-level security egress", () => {
  const vendorFixture = [
    {
      id: "v1",
      name: "Parts Depot",
      contacts: [],
      materials: [{ id: "m1", itemName: "Compressor", category: "HVAC", unitPrice: "12345.00" }],
    },
  ];

  it("strips vendor cost prices from staff responses", async () => {
    signIn({ role: "STAFF" });
    state.vendors = vendorFixture;

    const response = await getVendors(request("/api/vendors"));
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.data[0].materials[0].itemName).toBe("Compressor");
    expect(body.data[0].materials[0]).not.toHaveProperty("unitPrice");
  });

  it("keeps vendor cost prices when a set grants cost.view", async () => {
    signIn({
      role: "STAFF",
      sets: [{ id: "set-cost", name: "Cost Viewer", capabilities: ["cost.view"] }],
    });
    state.vendors = vendorFixture;

    const response = await getVendors(request("/api/vendors"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data[0].materials[0].unitPrice).toBe("12345.00");
  });
});
