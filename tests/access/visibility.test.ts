import { describe, expect, it } from "vitest";
import {
  appsForCapabilities,
  canSeeApp,
  findApp,
  quickCreateForCapabilities,
} from "../../lib/apps";
import { capabilitySet, type Capability } from "../../lib/access";

const staff = capabilitySet("STAFF");
const branchAdmin = capabilitySet("BRANCH_ADMIN");

function appIds(caps: ReadonlySet<Capability> | null | undefined) {
  return appsForCapabilities(caps).map((app) => app.id);
}

function tabIds(caps: ReadonlySet<Capability> | null | undefined, appId: string) {
  const app = appsForCapabilities(caps).find((entry) => entry.id === appId);
  return app ? app.tabs.map((tab) => tab.id) : [];
}

describe("capability-driven app and tab visibility", () => {
  it("shows staff only the apps their capabilities unlock", () => {
    const ids = appIds(staff);
    expect(ids).toContain("home");
    expect(ids).toContain("sales");
    expect(ids).toContain("purchasing");
    expect(ids).toContain("projects");
    expect(ids).toContain("design");
    expect(ids).toContain("operations");

    const setupTabs = tabIds(staff, "admin");
    expect(setupTabs).toEqual(["import-export"]);
  });

  it("withholds admin-only tabs from branch admins", () => {
    const setupTabs = tabIds(branchAdmin, "admin");
    expect(setupTabs).toContain("users");
    expect(setupTabs).toContain("statuses");
    expect(setupTabs).not.toContain("permission-sets");
    expect(setupTabs).not.toContain("sequences");
  });

  it("uses live permission-set capabilities to reveal additional tabs", () => {
    const granted = capabilitySet("STAFF", [
      "permission-sets.manage",
      "statuses.manage",
    ]);
    const setupTabs = tabIds(granted, "admin");
    expect(setupTabs).toContain("permission-sets");
    expect(setupTabs).toContain("statuses");
  });

  it("hides an app when none of its live tabs are permitted", () => {
    const noSales = new Set<Capability>(["users.manage"]);
    const sales = appsForCapabilities(noSales).find((app) => app.id === "sales");
    expect(sales).toBeUndefined();
    expect(canSeeApp(noSales, findApp("/companies"))).toBe(false);
  });

  it("filters quick-create actions by capability", () => {
    const staffActions = quickCreateForCapabilities(staff).map((action) => action.id);
    expect(staffActions).toEqual([
      "lead",
      "company",
      "contact",
      "opportunity",
      "quotation",
      "accreditation",
      "competitor",
      "project",
      "activity",
      "design-request",
      "invoice",
      "project-task",
      "service-ticket",
    ]);
    expect(staffActions).not.toContain("purchase-order");

    const readOnly = new Set<Capability>(["crm.read"]);
    const readOnlyActions = quickCreateForCapabilities(readOnly).map((action) => action.id);
    expect(readOnlyActions).not.toContain("company");
    expect(readOnlyActions).not.toContain("accreditation");
  });
});
