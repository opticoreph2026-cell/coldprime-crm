import { describe, expect, it } from "vitest";
import type { CrmEntityType } from "./crm-sync";

describe("CRM sync entity contract", () => {
  it("supports all Sales & Setup synchronization entities", async () => {
    const mod = await import("./crm-sync");
    const entities: CrmEntityType[] = [
      "lead",
      "company",
      "contact",
      "opportunity",
      "accreditation",
      "quotation",
      "activity",
      "project",
      "status",
      "dashboard",
      "notification",
    ];
    expect(() => mod.notifyCrmMutation(entities)).not.toThrow();
  });
});
