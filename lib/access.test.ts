import { describe, expect, it } from "vitest";
import {
  ROUTE_ACCESS_MATRIX,
  canAccessBranchRecord,
  capabilitiesForRole,
  hasCapability,
  projectForRole,
} from "./access";
import { CRM_OBJECTS, resolveRouteLabel } from "./objects";

describe("central access policy & capability matrix", () => {
  it("grants HEAD_ADMIN all capabilities", () => {
    const caps = capabilitiesForRole("HEAD_ADMIN");
    expect(caps).toContain("cost.view");
    expect(caps).toContain("branch.switch");
    expect(caps).toContain("emails.purge");
    expect(caps).toContain("sequence.configure");
    expect(caps).toContain("users.manage");
  });

  it("grants BRANCH_ADMIN branch-level admin capabilities but not cross-branch or purge", () => {
    expect(hasCapability("BRANCH_ADMIN", "cost.view")).toBe(true);
    expect(hasCapability("BRANCH_ADMIN", "users.manage")).toBe(true);
    expect(hasCapability("BRANCH_ADMIN", "statuses.manage")).toBe(true);
    expect(hasCapability("BRANCH_ADMIN", "mailbox.shared")).toBe(true);
    expect(hasCapability("BRANCH_ADMIN", "branch.switch")).toBe(false);
    expect(hasCapability("BRANCH_ADMIN", "emails.purge")).toBe(false);
    expect(hasCapability("BRANCH_ADMIN", "sequence.configure")).toBe(false);
  });

  it("restricts STAFF from admin, shared mailbox, and cost/margin capabilities", () => {
    expect(hasCapability("STAFF", "crm.read")).toBe(true);
    expect(hasCapability("STAFF", "crm.write")).toBe(true);
    expect(hasCapability("STAFF", "cost.view")).toBe(false);
    expect(hasCapability("STAFF", "margin.view")).toBe(false);
    expect(hasCapability("STAFF", "users.manage")).toBe(false);
    expect(hasCapability("STAFF", "statuses.manage")).toBe(false);
    expect(hasCapability("STAFF", "mailbox.shared")).toBe(false);
  });

  it("denies unknown or null roles", () => {
    expect(capabilitiesForRole(null)).toEqual([]);
    expect(hasCapability("UNKNOWN", "crm.read")).toBe(false);
  });

  it("enforces every route in ROUTE_ACCESS_MATRIX consistently", () => {
    for (const rule of ROUTE_ACCESS_MATRIX) {
      expect(hasCapability("HEAD_ADMIN", rule.requiredCapability)).toBe(true);
      if (rule.requiredCapability === "branch.switch" || rule.requiredCapability === "sequence.configure") {
        expect(hasCapability("BRANCH_ADMIN", rule.requiredCapability)).toBe(false);
      }
      if (rule.requiredCapability !== "crm.read") {
        expect(hasCapability("STAFF", rule.requiredCapability)).toBe(false);
      }
    }
  });
});

describe("field-level security (projectForRole)", () => {
  const sample = {
    id: "q1",
    total: "1200.00",
    unitPrice: "800.00",
    internalTotal: "800.00",
    margin: "400.00",
    nested: { vendorDiscountBps: 4000, label: "VRV" },
  };

  it("preserves cost and margin fields for roles with cost.view", () => {
    const adminView = projectForRole(sample, "BRANCH_ADMIN");
    expect(adminView.unitPrice).toBe("800.00");
    expect(adminView.margin).toBe("400.00");
    expect(adminView.nested.vendorDiscountBps).toBe(4000);
  });

  it("strips all cost, margin, and vendor discount fields for STAFF", () => {
    const staffView = projectForRole(sample, "STAFF") as Record<string, unknown>;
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
    expect(resolveRouteLabel("/companies/abc")).toBe("Company Record");
    expect(resolveRouteLabel("/leads")).toBe("Leads");
    expect(resolveRouteLabel("/dashboard")).toBe("Home");
  });
});
