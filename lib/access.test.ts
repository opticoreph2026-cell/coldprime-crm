import { describe, expect, it } from "vitest";
import {
  CAPABILITIES,
  CAPABILITY_DEFINITIONS,
  ROUTE_ACCESS_MATRIX,
  canAccessBranchRecord,
  capabilitiesForRole,
  capabilitySet,
  hasCapability,
  isCapability,
  projectForCapabilities,
  sanitizeCapabilities,
  routeAccessFor,
} from "./access";
import { CRM_OBJECTS, resolveRouteLabel } from "./objects";

const HEAD = capabilitySet("HEAD_ADMIN");
const BRANCH = capabilitySet("BRANCH_ADMIN");
const STAFF = capabilitySet("STAFF");

describe("central access policy & capability matrix", () => {
  it("grants HEAD_ADMIN every declared capability", () => {
    for (const cap of CAPABILITIES) {
      expect(hasCapability(HEAD, cap)).toBe(true);
    }
  });

  it("grants BRANCH_ADMIN branch-level admin capabilities but not cross-branch, purge, or numbering", () => {
    expect(hasCapability(BRANCH, "cost.view")).toBe(true);
    expect(hasCapability(BRANCH, "users.manage")).toBe(true);
    expect(hasCapability(BRANCH, "statuses.manage")).toBe(true);
    expect(hasCapability(BRANCH, "mailbox.shared")).toBe(true);
    expect(hasCapability(BRANCH, "emails.manage")).toBe(true);
    expect(hasCapability(BRANCH, "branch.switch")).toBe(false);
    expect(hasCapability(BRANCH, "emails.purge")).toBe(false);
    expect(hasCapability(BRANCH, "sequence.configure")).toBe(false);
  });

  it("restricts STAFF from admin, shared mailbox, and cost/margin capabilities", () => {
    expect(hasCapability(STAFF, "crm.read")).toBe(true);
    expect(hasCapability(STAFF, "crm.write")).toBe(true);
    expect(hasCapability(STAFF, "cost.view")).toBe(false);
    expect(hasCapability(STAFF, "margin.view")).toBe(false);
    expect(hasCapability(STAFF, "users.manage")).toBe(false);
    expect(hasCapability(STAFF, "statuses.manage")).toBe(false);
    expect(hasCapability(STAFF, "mailbox.shared")).toBe(false);
    expect(hasCapability(STAFF, "emails.manage")).toBe(false);
  });

  it("denies unknown or null roles", () => {
    expect(capabilitiesForRole(null)).toEqual([]);
    expect(hasCapability(capabilitySet("UNKNOWN"), "crm.read")).toBe(false);
  });

  it("adds permission-set capabilities on top of the base profile", () => {
    const granted = capabilitySet("STAFF", ["cost.view", "cost.view", "audit.view"]);
    expect(hasCapability(granted, "cost.view")).toBe(true);
    expect(hasCapability(granted, "audit.view")).toBe(true);
    expect(hasCapability(granted, "users.manage")).toBe(false);
    expect(hasCapability(STAFF, "cost.view")).toBe(false);
  });

  it("ignores unknown capability names (deny by default)", () => {
    expect(isCapability("cost.view")).toBe(true);
    expect(isCapability("cost.export")).toBe(false);
    expect(hasCapability(capabilitySet("STAFF", ["cost.export"]), "cost.view")).toBe(false);
  });

  it("sanitizes capability lists in canonical order without duplicates", () => {
    expect(sanitizeCapabilities(["bogus", "audit.view", "cost.view", "audit.view"])).toEqual([
      "cost.view",
      "audit.view",
    ]);
  });

  it("has a definition for every declared capability", () => {
    expect(CAPABILITY_DEFINITIONS.map((entry) => entry.id)).toEqual([...CAPABILITIES]);
  });

  it("enforces every capability in ROUTE_ACCESS_MATRIX consistently", () => {
    for (const rule of ROUTE_ACCESS_MATRIX) {
      if (rule.access === "authenticated" || rule.access === "cron") continue;
      expect(isCapability(rule.access)).toBe(true);
      expect(hasCapability(HEAD, rule.access)).toBe(true);
    }
  });

  it("matches dynamic route templates and rejects undeclared paths/methods", () => {
    expect(routeAccessFor("/api/users/abc", "GET")).toBe("users.manage");
    expect(routeAccessFor("/api/users/abc", "DELETE")).toBe("users.delete");
    expect(routeAccessFor("/api/permission-sets", "GET")).toBe("permission-sets.manage");
    expect(routeAccessFor("/api/emails/templates", "GET")).toBe("authenticated");
    expect(routeAccessFor("/api/emails/templates", "POST")).toBe("emails.manage");
    expect(routeAccessFor("/api/companies/abc", "DELETE")).toBe("crm.write");
    expect(routeAccessFor("/api/companies", "GET")).toBe("crm.read");
    expect(routeAccessFor("/api/companies", "PATCH")).toBeNull();
    expect(routeAccessFor("/api/nope", "GET")).toBeNull();
  });
});

describe("field-level security (projectForCapabilities)", () => {
  const sample = {
    id: "q1",
    total: "1200.00",
    unitPrice: "800.00",
    internalTotal: "800.00",
    margin: "400.00",
    nested: { vendorDiscountBps: 4000, label: "VRV" },
  };

  it("preserves cost and margin fields when the caller holds cost.view", () => {
    const adminView = projectForCapabilities(sample, capabilitySet("BRANCH_ADMIN"));
    expect(adminView.unitPrice).toBe("800.00");
    expect(adminView.margin).toBe("400.00");
    expect(adminView.nested.vendorDiscountBps).toBe(4000);
  });

  it("preserves cost fields when a permission set grants cost.view", () => {
    const grantedView = projectForCapabilities(sample, capabilitySet("STAFF", ["cost.view"]));
    expect(grantedView.unitPrice).toBe("800.00");
  });

  it("strips all cost, margin, and vendor discount fields without cost.view", () => {
    const staffView = projectForCapabilities(sample, STAFF) as Record<string, unknown>;
    expect(staffView.total).toBe("1200.00");
    expect("unitPrice" in staffView).toBe(false);
    expect("internalTotal" in staffView).toBe(false);
    expect("margin" in staffView).toBe(false);
    expect("vendorDiscountBps" in (staffView.nested as Record<string, unknown>)).toBe(false);
  });
});

describe("branch isolation rules", () => {
  it("allows HEAD_ADMIN without activeBranchId across branches", () => {
    expect(
      canAccessBranchRecord({
        role: "HEAD_ADMIN",
        callerBranchId: "cebu",
        activeBranchId: null,
        recordBranchId: "manila",
      })
    ).toBe(true);
  });

  it("pins HEAD_ADMIN with activeBranchId to the selected branch", () => {
    expect(
      canAccessBranchRecord({
        role: "HEAD_ADMIN",
        callerBranchId: "cebu",
        activeBranchId: "cebu",
        recordBranchId: "manila",
      })
    ).toBe(false);
  });

  it("blocks STAFF and BRANCH_ADMIN from cross-branch records", () => {
    expect(
      canAccessBranchRecord({
        role: "STAFF",
        callerBranchId: "cebu",
        recordBranchId: "manila",
      })
    ).toBe(false);
    expect(
      canAccessBranchRecord({
        role: "BRANCH_ADMIN",
        callerBranchId: "cebu",
        recordBranchId: "cebu",
      })
    ).toBe(true);
  });
});

describe("CRM object registry", () => {
  it("registers core CRM objects and resolves route labels", () => {
    expect(CRM_OBJECTS.company.listHref).toBe("/companies");
    expect(CRM_OBJECTS.vendor.hasCostFields).toBe(true);
    expect(CRM_OBJECTS.opportunity.listHref).toBe("/opportunities");
    expect(CRM_OBJECTS.opportunity.apiBase).toBe("/api/opportunities");
    expect(CRM_OBJECTS.opportunity.detailHrefPrefix).toBe("/opportunities/");
    expect(CRM_OBJECTS.lead.listHref).toBe("/leads");
    expect(CRM_OBJECTS.lead.apiBase).toBe("/api/leads");
    expect(CRM_OBJECTS.competitor.apiBase).toBe("/api/competitors");
    expect(resolveRouteLabel("/companies/abc")).toBe("Company Record");
    expect(resolveRouteLabel("/contacts/abc")).toBe("Contact Record");
    expect(resolveRouteLabel("/opportunities")).toBe("Opportunities");
    expect(resolveRouteLabel("/opportunities/abc")).toBe("Opportunity Record");
    expect(resolveRouteLabel("/leads")).toBe("Leads");
    expect(resolveRouteLabel("/competitors")).toBe("Competitors");
    expect(resolveRouteLabel("/dashboard")).toBe("Home");
  });
});
