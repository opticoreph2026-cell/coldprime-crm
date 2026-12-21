import { describe, expect, it } from "vitest";
import { leadCreateSchema, leadConvertSchema, leadUpdateSchema } from "./lead";
import {
  opportunityContactRoleSchema,
  opportunityCreateSchema,
  opportunityMergeSchema,
  opportunityOutcomeSchema,
  opportunityUpdateSchema,
} from "./opportunity";
import { activityCreateSchema, activityUpdateSchema } from "./activity";
import { competitorCreateSchema, competitorUpdateSchema } from "./competitor";
import {
  statusDefinitionCreateSchema,
  statusDefinitionUpdateSchema,
  statusReorderSchema,
} from "./status-definition";
import {
  accountRelationshipCreateSchema,
  companyCreateRequestSchema,
  companyMergeSchema,
  companyUpdateSchema,
} from "./company";
import { documentCreateSchema } from "./document";

describe("lead validation schemas", () => {
  it("accepts minimal and full intake payloads", () => {
    expect(leadCreateSchema.safeParse({ title: "Chiller inquiry" }).success).toBe(true);
    const full = leadCreateSchema.safeParse({
      companyName: "Cebu Grand Hotel",
      contactName: "Ana Garcia",
      email: "ana@cebugrand.com",
      phone: "09171234501",
      source: "Referral",
      type: "PROJECT_BID",
      status: "New",
      priority: "High",
      disqualificationReason: "",
      notes: "Needs site visit",
      assignedTo: "Ana",
    });
    expect(full.success).toBe(true);
  });

  it("rejects invalid email, type, priority and lengths", () => {
    expect(leadCreateSchema.safeParse({ email: "not-an-email" }).success).toBe(false);
    expect(leadCreateSchema.safeParse({ type: "BOGUS" }).success).toBe(false);
    expect(leadCreateSchema.safeParse({ priority: "Urgent" }).success).toBe(false);
    expect(leadCreateSchema.safeParse({ title: "x".repeat(201) }).success).toBe(false);
  });

  it("accepts custom sources as well as seeded picklist sources", () => {
    expect(leadCreateSchema.safeParse({ source: "Consultant Recommendation" }).success).toBe(true);
    expect(leadCreateSchema.safeParse({ source: "Trade show" }).success).toBe(true);
    expect(leadCreateSchema.safeParse({ source: "x".repeat(201) }).success).toBe(false);
  });

  it("validates lead updates with optimistic version", () => {
    expect(leadUpdateSchema.safeParse({}).success).toBe(true);
    expect(leadUpdateSchema.safeParse({ version: 1, status: "Contacted" }).success).toBe(true);
    expect(leadUpdateSchema.safeParse({ version: 0 }).success).toBe(false);
  });

  it("validates conversion payloads and nested opportunity fields", () => {
    expect(leadConvertSchema.safeParse({}).success).toBe(true);
    const parsed = leadConvertSchema.safeParse({
      companyName: "New Account",
      contactName: "Ana Garcia",
      email: "ana@example.com",
      phone: "09171234501",
      confirmDuplicate: true,
      opportunity: {
        type: "DESIGN_PARTNERSHIP",
        priority: "Medium",
        estimatedValue: "250000.50",
        legacyAmount: 250000.5,
        nextFollowUp: "2026-12-30",
        closeDate: "2027-01-15",
        ownerId: "user_1",
      },
    });
    expect(parsed.success).toBe(true);
    expect(
      leadConvertSchema.safeParse({ opportunity: { estimatedValue: "abc" } }).success
    ).toBe(false);
    expect(
      leadConvertSchema.safeParse({ opportunity: { closeDate: "not-a-date" } }).success
    ).toBe(false);
    expect(leadConvertSchema.safeParse({ email: "bad" }).success).toBe(false);
    expect(
      leadConvertSchema.safeParse({ opportunity: { type: "NOPE" } }).success
    ).toBe(false);
  });
});

describe("opportunity validation schemas", () => {
  it("accepts pipeline, bid tracker and outcome fields", () => {
    const created = opportunityCreateSchema.safeParse({
      companyId: "co_1",
      contactId: "ct_1",
      type: "PROJECT_BID",
      status: "Quotation Sent",
      priority: "High",
      estimatedValue: "120000",
      legacyAmount: "100000",
      ownerId: "user_1",
      nextStep: "Submit bid",
      closeDate: "2027-02-01",
      productsOfInterest: ["Chillers", "AHU"],
      teamMembers: ["Ana"],
      competitorId: "comp_1",
      bidInvitationDate: "2026-12-01",
      bidDeadline: "2026-12-20",
      preBidConferenceAt: "2026-12-05",
      siteVisitDate: "2026-12-08",
      bidBondRequired: true,
      bidBondAmount: "50000",
      bidSubmissionStatus: "In preparation",
    });
    expect(created.success).toBe(true);

    expect(
      opportunityUpdateSchema.safeParse({ version: 2, status: "Negotiation" }).success
    ).toBe(true);
    expect(opportunityUpdateSchema.safeParse({ version: -1 }).success).toBe(false);
  });

  it("rejects malformed values and empty list items", () => {
    expect(opportunityCreateSchema.safeParse({ type: "UNKNOWN" }).success).toBe(false);
    expect(opportunityCreateSchema.safeParse({ priority: "Critical" }).success).toBe(false);
    expect(opportunityCreateSchema.safeParse({ estimatedValue: "abc" }).success).toBe(false);
    expect(opportunityCreateSchema.safeParse({ bidDeadline: "soon" }).success).toBe(false);
    expect(
      opportunityCreateSchema.safeParse({ productsOfInterest: ["Chillers", ""] }).success
    ).toBe(false);
  });

  it("validates outcome, contact role and merge payloads", () => {
    expect(
      opportunityOutcomeSchema.safeParse({
        status: "Won",
        outcomeReason: "Price",
        outcomeNotes: "Best technical fit",
        competitorId: "comp_1",
        outcomePriceGap: "12.50",
        version: 3,
      }).success
    ).toBe(true);
    expect(opportunityOutcomeSchema.safeParse({}).success).toBe(true);
    expect(opportunityOutcomeSchema.safeParse({ outcomePriceGap: "free" }).success).toBe(false);
    expect(opportunityOutcomeSchema.safeParse({ version: 0 }).success).toBe(false);

    expect(
      opportunityContactRoleSchema.safeParse({
        contactId: "ct_1",
        role: "Decision Maker",
        isPrimary: true,
      }).success
    ).toBe(true);
    expect(opportunityContactRoleSchema.safeParse({ contactId: "", role: "Procurement" }).success).toBe(
      false
    );
    expect(opportunityContactRoleSchema.safeParse({ contactId: "ct_1", role: "   " }).success).toBe(
      false
    );

    expect(
      opportunityMergeSchema.safeParse({ primaryId: "opp_1", duplicateId: "opp_2" }).success
    ).toBe(true);
    expect(opportunityMergeSchema.safeParse({ primaryId: "opp_1" }).success).toBe(false);
  });
});

describe("activity validation schemas", () => {
  it("accepts tasks, events and recurrence rules", () => {
    expect(
      activityCreateSchema.safeParse({
        type: "Follow-Up",
        category: "task",
        status: "Open",
        dueDate: "2026-12-20",
        assigneeId: "user_1",
        opportunityId: "opp_1",
        recurrenceRule: "weekly",
        recurrenceUntil: "2027-03-01",
        recurrenceInterval: 2,
        allDay: true,
      }).success
    ).toBe(true);
    expect(
      activityCreateSchema.safeParse({ type: "Meeting", category: "event", recurrenceRule: "" })
        .success
    ).toBe(true);
    expect(activityCreateSchema.safeParse({ type: "Note", category: "note", leadId: "lead_1" }).success).toBe(
      true
    );
  });

  it("rejects missing type, unknown category/status and invalid recurrence", () => {
    expect(activityCreateSchema.safeParse({}).success).toBe(false);
    expect(activityCreateSchema.safeParse({ type: "   " }).success).toBe(false);
    expect(activityCreateSchema.safeParse({ type: "Call", category: "sms" }).success).toBe(false);
    expect(activityCreateSchema.safeParse({ type: "Call", status: "Done" }).success).toBe(false);
    expect(activityCreateSchema.safeParse({ type: "Call", recurrenceRule: "yearly" }).success).toBe(
      false
    );
    expect(activityCreateSchema.safeParse({ type: "Call", recurrenceInterval: 0 }).success).toBe(
      false
    );
    expect(
      activityCreateSchema.safeParse({ type: "Call", recurrenceInterval: 366 }).success
    ).toBe(false);
    expect(activityCreateSchema.safeParse({ type: "Call", dueDate: "someday" }).success).toBe(false);
  });

  it("validates activity updates", () => {
    expect(activityUpdateSchema.safeParse({}).success).toBe(true);
    expect(activityUpdateSchema.safeParse({ status: "Completed", endDate: "2026-12-21" }).success).toBe(
      true
    );
    expect(activityUpdateSchema.safeParse({ type: "" }).success).toBe(false);
    expect(activityUpdateSchema.safeParse({ category: "bogus" }).success).toBe(false);
  });
});

describe("competitor, status, company and document validation schemas", () => {
  it("validates competitors", () => {
    expect(competitorCreateSchema.safeParse({ name: "Carrier PH" }).success).toBe(true);
    expect(
      competitorCreateSchema.safeParse({
        name: "  Trane  ",
        brandsCarried: "Trane",
        typicalPricing: "Premium",
        website: "https://example.com",
        notes: "Main rival",
        isActive: false,
      }).success
    ).toBe(true);
    expect(competitorCreateSchema.safeParse({ name: "  " }).success).toBe(false);
    expect(competitorCreateSchema.safeParse({}).success).toBe(false);
    expect(competitorUpdateSchema.safeParse({ version: 2, isActive: true }).success).toBe(true);
    expect(competitorUpdateSchema.safeParse({ version: 0 }).success).toBe(false);
  });

  it("validates status semantics, probabilities and ordering", () => {
    expect(
      statusDefinitionCreateSchema.safeParse({
        name: "Verbal Yes",
        type: "opportunity",
        semantic: "won",
        probability: 100,
        sortOrder: 90,
      }).success
    ).toBe(true);
    expect(
      statusDefinitionCreateSchema.safeParse({
        name: "Mystery",
        type: "opportunity",
        semantic: "closed",
      }).success
    ).toBe(false);
    expect(
      statusDefinitionCreateSchema.safeParse({
        name: "Bad Prob",
        type: "opportunity",
        probability: 101,
      }).success
    ).toBe(false);
    expect(
      statusDefinitionUpdateSchema.safeParse({ semantic: null, probability: null, isActive: false })
        .success
    ).toBe(true);
    expect(statusReorderSchema.safeParse({ type: "opportunity", ids: ["a", "b"] }).success).toBe(
      true
    );
    expect(statusReorderSchema.safeParse({ type: "opportunity", ids: [] }).success).toBe(false);
  });

  it("validates account fields, relationships and merges", () => {
    expect(
      companyCreateRequestSchema.safeParse({
        name: "Cebu Grand Hotel",
        registeredName: "Cebu Grand Hotel Corporation",
        tin: "123-456-789-000",
        parentCompanyId: "co_parent",
        barangay: "Lahug",
        city: "Cebu City",
        province: "Cebu",
        confirmDuplicate: true,
      }).success
    ).toBe(true);
    expect(companyUpdateSchema.safeParse({ version: 1, tin: "123" }).success).toBe(true);
    expect(
      accountRelationshipCreateSchema.safeParse({
        toCompanyId: "co_2",
        role: "Owner/End-client",
        notes: "Parent account",
      }).success
    ).toBe(true);
    expect(accountRelationshipCreateSchema.safeParse({ toCompanyId: "", role: "Developer" }).success).toBe(
      false
    );
    expect(companyMergeSchema.safeParse({ primaryId: "co_1", duplicateId: "co_2" }).success).toBe(
      true
    );
  });

  it("validates documents linked to an opportunity", () => {
    expect(
      documentCreateSchema.safeParse({
        category: "Quotation",
        fileName: "quote.pdf",
        fileUrl: "https://example.com/quote.pdf",
        opportunityId: "opp_1",
      }).success
    ).toBe(true);
    expect(
      documentCreateSchema.safeParse({
        category: "Unknown",
        fileName: "x.pdf",
        fileUrl: "https://example.com/x.pdf",
      }).success
    ).toBe(false);
    expect(
      documentCreateSchema.safeParse({ category: "Contract", fileName: "", fileUrl: "https://x" })
        .success
    ).toBe(false);
    expect(
      documentCreateSchema.safeParse({
        category: "Contract",
        fileName: "xss.pdf",
        fileUrl: "javascript:alert(1)",
      }).success
    ).toBe(false);
    expect(
      documentCreateSchema.safeParse({
        category: "Contract",
        fileName: "local.pdf",
        fileUrl: "not-a-url",
      }).success
    ).toBe(false);
  });
});
