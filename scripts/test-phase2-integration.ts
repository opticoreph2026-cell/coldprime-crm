import "dotenv/config";
import { createHash } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { PrismaClient } from "../lib/prisma/client/client";
import { convertLeadInTransaction, LeadConversionError } from "../lib/leads/convert";
import { findCompanyDuplicates } from "../lib/duplicates";
import {
  isLostSemantic,
  isWonSemantic,
  resolveStatusSemantic,
  statusProbability,
} from "../lib/status";
import type { StatusLike } from "../lib/status";
import {
  processPendingOutboxEvents,
  scheduleDealSpineEvents,
} from "../lib/outbox-consumers";
import { ACTIVITY_STATUSES } from "../lib/enums";

/**
 * Phase 2 integration / atomicity check. Runs against an ephemeral local or
 * CI Postgres database (never production): refuses non-local hosts.
 *
 * Proves:
 *  - Lead -> Account + Contact + Opportunity conversion success path,
 *    provenance preservation and duplicate handling (409 + confirm/link)
 *  - Convert atomicity under injected failure after every step
 *  - Account relationships, contact roles and competitor constraints
 *  - Semantic status resolution and outbox scheduling/consumption idempotency
 */

const BRANCH_ID = "branch_phase2_it";
const USER_ID = "user_phase2_it";
const USER_EMAIL = "phase2-it@coldprime.test";

function parseDatabaseUrl(url: string) {
  const parsed = new URL(url);
  const sslmode = parsed.searchParams.get("sslmode");
  parsed.searchParams.delete("sslmode");
  return {
    host: parsed.hostname,
    connectionString: parsed.toString(),
    ssl: sslmode === "disable" ? false : { rejectUnauthorized: false },
  };
}

let checks = 0;
function assert(condition: unknown, message: string): asserts condition {
  checks++;
  if (!condition) throw new Error(`ASSERT FAILED: ${message}`);
}

function assertEqual(actual: unknown, expected: unknown, message: string) {
  checks++;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `ASSERT FAILED: ${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`
    );
  }
}

async function expectConversionError(
  action: () => Promise<unknown>,
  status: number,
  code: string,
  label: string
): Promise<LeadConversionError> {
  try {
    await action();
  } catch (error) {
    assert(error instanceof LeadConversionError, `${label}: expected LeadConversionError`);
    assertEqual(error.status, status, `${label}: status`);
    assertEqual(error.code, code, `${label}: code`);
    return error;
  }
  throw new Error(`ASSERT FAILED: ${label}: expected conversion to fail`);
}

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) throw new Error("DATABASE_URL is required");
const parsedUrl = parseDatabaseUrl(dbUrl);
if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(parsedUrl.host)) {
  throw new Error(
    `Refusing to run destructive Phase 2 integration tests against non-local host "${parsedUrl.host}"`
  );
}

const pool = new pg.Pool({ connectionString: parsedUrl.connectionString, ssl: parsedUrl.ssl });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

const OPPORTUNITY_DEFS = [
  { name: "Bid Open", semantic: "open", probability: 30, sortOrder: 10 },
  { name: "Bid Negotiation", semantic: "open", probability: 70, sortOrder: 20 },
  { name: "Bid Awarded", semantic: "won", probability: 100, sortOrder: 30 },
  { name: "Bid Declined", semantic: "lost", probability: 0, sortOrder: 40 },
  { name: "Bid Disqualified", semantic: "disqualified", probability: 0, sortOrder: 50 },
  { name: "Bid Pending", semantic: "on_hold", probability: 25, sortOrder: 60 },
];

const LEAD_DEFS = [
  { name: "Inquiry Open", semantic: "open", probability: 20, sortOrder: 10 },
  { name: "Inquiry Parked", semantic: "nurture", probability: 15, sortOrder: 20 },
  { name: "Inquiry Drop", semantic: "disqualified", probability: 0, sortOrder: 30 },
  { name: "Inquiry Converted", semantic: "converted", probability: 100, sortOrder: 40 },
];

async function cleanupBranch() {
  await prisma.auditLog.deleteMany({ where: { branchId: BRANCH_ID } });
  await prisma.activity.deleteMany({ where: { branchId: BRANCH_ID } });
  await prisma.eventOutbox.deleteMany({ where: { branchId: BRANCH_ID } });
  await prisma.document.deleteMany({ where: { branchId: BRANCH_ID } });
  await prisma.opportunityContactRole.deleteMany({ where: { branchId: BRANCH_ID } });
  await prisma.accountRelationship.deleteMany({ where: { branchId: BRANCH_ID } });
  await prisma.lead.deleteMany({ where: { branchId: BRANCH_ID } });
  await prisma.opportunity.deleteMany({ where: { branchId: BRANCH_ID } });
  await prisma.competitor.deleteMany({ where: { branchId: BRANCH_ID } });
  await prisma.contact.deleteMany({ where: { branchId: BRANCH_ID } });
  await prisma.company.deleteMany({ where: { branchId: BRANCH_ID } });
  await prisma.statusDefinition.deleteMany({ where: { branchId: BRANCH_ID } });
  await prisma.user.deleteMany({ where: { branchId: BRANCH_ID } });
  await prisma.branch.deleteMany({ where: { id: BRANCH_ID } });
}

async function setup() {
  await cleanupBranch();
  await prisma.branch.create({
    data: {
      id: BRANCH_ID,
      name: "Phase 2 Integration",
      slug: "phase2-it",
      domain: "phase2-it.coldprime-crm.local",
    },
  });
  await prisma.user.create({
    data: {
      id: USER_ID,
      email: USER_EMAIL,
      name: "Phase 2 Tester",
      password: "not-a-real-password-hash",
      role: "STAFF",
      branchId: BRANCH_ID,
    },
  });
  for (const row of OPPORTUNITY_DEFS) {
    await prisma.statusDefinition.create({
      data: { branchId: BRANCH_ID, type: "opportunity", ...row },
    });
  }
  for (const row of LEAD_DEFS) {
    await prisma.statusDefinition.create({
      data: { branchId: BRANCH_ID, type: "lead", ...row },
    });
  }
}

async function counts() {
  const [
    companies,
    contacts,
    opportunities,
    leads,
    activities,
    outbox,
    audits,
    documents,
  ] = await Promise.all([
    prisma.company.count({ where: { branchId: BRANCH_ID } }),
    prisma.contact.count({ where: { branchId: BRANCH_ID } }),
    prisma.opportunity.count({ where: { branchId: BRANCH_ID } }),
    prisma.lead.count({ where: { branchId: BRANCH_ID, deletedAt: null } }),
    prisma.activity.count({ where: { branchId: BRANCH_ID } }),
    prisma.eventOutbox.count({ where: { branchId: BRANCH_ID } }),
    prisma.auditLog.count({ where: { branchId: BRANCH_ID } }),
    prisma.document.count({ where: { branchId: BRANCH_ID } }),
  ]);
  return { companies, contacts, opportunities, leads, activities, outbox, audits, documents };
}

async function main() {
  await setup();

  // ---------------------------------------------------------------------
  // 1. Convert success path
  // ---------------------------------------------------------------------
  const lead1 = await prisma.lead.create({
    data: {
      id: "lead_it_convert",
      branchId: BRANCH_ID,
      title: "Chiller replacement inquiry",
      companyName: "Acme Phase2 Hotel",
      contactName: "Jane Doe",
      email: "jane@acme-phase2.test",
      phone: "+63 917 555 0100",
      source: "Referral",
      type: "PROJECT_BID",
      status: "Inquiry Open",
      priority: "High",
      notes: "Initial inquiry notes",
      assignedTo: "Tester",
    },
  });
  const leadActivity = await prisma.activity.create({
    data: {
      id: "act_it_lead",
      branchId: BRANCH_ID,
      leadId: lead1.id,
      type: "Call",
      category: "call",
      status: "Completed",
      description: "Initial inquiry call",
    },
  });

  const beforeConvert = await counts();
  const converted = await prisma.$transaction((tx) =>
    convertLeadInTransaction(tx, {
      leadId: lead1.id,
      branchId: BRANCH_ID,
      userId: USER_ID,
      input: {
        opportunity: {
          estimatedValue: "150000.50",
          nextStep: "Site visit",
          nextFollowUp: "2026-12-30",
          closeDate: "2027-01-15",
        },
      },
      now: new Date("2026-12-17T00:00:00.000Z"),
    })
  );

  assertEqual(converted.company.created, true, "convert: company created flag");
  assertEqual(converted.company.name, "Acme Phase2 Hotel", "convert: company name");
  assertEqual(converted.contact?.created, true, "convert: contact created flag");
  assertEqual(converted.contact?.firstName, "Jane", "convert: contact first name");
  assertEqual(converted.contact?.lastName, "Doe", "convert: contact last name");
  assert(converted.opportunity.id, "convert: opportunity id");
  assertEqual(converted.opportunity.status, "Bid Open", "convert: default status by sortOrder");
  assertEqual(converted.opportunity.type, "PROJECT_BID", "convert: opportunity type");

  const afterConvert = await counts();
  assertEqual(afterConvert.companies, beforeConvert.companies + 1, "convert: +1 company");
  assertEqual(afterConvert.contacts, beforeConvert.contacts + 1, "convert: +1 contact");
  assertEqual(afterConvert.opportunities, beforeConvert.opportunities + 1, "convert: +1 opportunity");
  assertEqual(afterConvert.leads, beforeConvert.leads, "convert: lead retained");
  assertEqual(afterConvert.activities, beforeConvert.activities, "convert: no new activity");
  assertEqual(afterConvert.outbox, beforeConvert.outbox + 1, "convert: +1 outbox event");

  const company = await prisma.company.findUniqueOrThrow({ where: { id: converted.company.id } });
  assertEqual(company.email, "jane@acme-phase2.test", "convert: company email");
  assertEqual(company.mobile1, "+63 917 555 0100", "convert: company phone");
  assertEqual(company.source, "Referral", "convert: company source");

  const contact = await prisma.contact.findUniqueOrThrow({ where: { id: converted.contact!.id } });
  assertEqual(contact.companyId, company.id, "convert: contact linked to company");
  assertEqual(contact.email, "jane@acme-phase2.test", "convert: contact email");
  assertEqual(contact.mobile, "+63 917 555 0100", "convert: contact mobile");

  const opportunity = await prisma.opportunity.findUniqueOrThrow({
    where: { id: converted.opportunity.id },
  });
  assertEqual(opportunity.companyId, company.id, "convert: opportunity company");
  assertEqual(opportunity.contactId, contact.id, "convert: opportunity contact");
  assertEqual(opportunity.legacyAmount?.toString(), "150000.5", "convert: legacyAmount copied");
  assertEqual(opportunity.estimatedValue?.toString(), "150000.5", "convert: estimatedValue");
  assertEqual(opportunity.priority, "High", "convert: priority from lead");
  assertEqual(opportunity.source, "Referral", "convert: source from lead");
  assertEqual(opportunity.notes, "Initial inquiry notes", "convert: notes from lead");
  assertEqual(opportunity.assignedTo, "Tester", "convert: assignedTo from lead");
  assertEqual(opportunity.nextStep, "Site visit", "convert: nextStep");
  assert(opportunity.nextFollowUp instanceof Date, "convert: nextFollowUp set");
  assert(opportunity.closeDate instanceof Date, "convert: closeDate set");

  const convertedLead = await prisma.lead.findUniqueOrThrow({ where: { id: lead1.id } });
  assert(convertedLead.convertedAt instanceof Date, "convert: lead convertedAt");
  assertEqual(convertedLead.convertedCompanyId, company.id, "convert: lead convertedCompanyId");
  assertEqual(convertedLead.convertedContactId, contact.id, "convert: lead convertedContactId");
  assertEqual(
    convertedLead.convertedOpportunityId,
    opportunity.id,
    "convert: lead convertedOpportunityId"
  );
  assertEqual(convertedLead.convertedById, USER_ID, "convert: lead convertedById");
  assertEqual(convertedLead.status, "Inquiry Converted", "convert: lead semantic converted status");
  assertEqual(convertedLead.version, 2, "convert: lead version incremented");

  const movedActivity = await prisma.activity.findUniqueOrThrow({ where: { id: leadActivity.id } });
  assertEqual(movedActivity.leadId, lead1.id, "convert: activity keeps lead provenance");
  assertEqual(movedActivity.opportunityId, opportunity.id, "convert: activity moved to opportunity");

  const convertOutbox = await prisma.eventOutbox.findUnique({
    where: { dedupeKey: `lead:${lead1.id}:converted` },
  });
  assert(convertOutbox, "convert: lead.converted outbox event");
  assertEqual(convertOutbox.status, "pending", "convert: outbox pending");
  assertEqual(
    (convertOutbox.payload as Record<string, unknown>).opportunityId,
    opportunity.id,
    "convert: outbox payload opportunityId"
  );

  const convertAudits = await prisma.auditLog.findMany({
    where: { branchId: BRANCH_ID, entityId: lead1.id },
    orderBy: { createdAt: "asc" },
  });
  assert(
    convertAudits.some((a) => a.action === "CONVERT" && a.entity === "lead"),
    "convert: CONVERT audit"
  );
  assert(
    convertAudits.some(
      (a) =>
        a.action === "STATUS_CHANGE" &&
        (a.details as Record<string, unknown> | null)?.from === "Inquiry Open" &&
        (a.details as Record<string, unknown> | null)?.to === "Inquiry Converted"
    ),
    "convert: lead STATUS_CHANGE audit"
  );
  const createAudits = await prisma.auditLog.findMany({
    where: { branchId: BRANCH_ID, action: "CREATE", entityId: opportunity.id },
  });
  assert(createAudits.length === 1, "convert: opportunity CREATE audit");

  // Already converted -> 409 ALREADY_CONVERTED, no new rows
  const beforeAlready = await counts();
  await expectConversionError(
    () =>
      prisma.$transaction((tx) =>
        convertLeadInTransaction(tx, {
          leadId: lead1.id,
          branchId: BRANCH_ID,
          userId: USER_ID,
          input: {},
        })
      ),
    409,
    "ALREADY_CONVERTED",
    "already converted"
  );
  assertEqual(await counts(), beforeAlready, "already converted: no writes");

  // ---------------------------------------------------------------------
  // 2. Duplicate matching, confirmDuplicate and linking existing account
  // ---------------------------------------------------------------------
  const dupLead = await prisma.lead.create({
    data: {
      id: "lead_it_dup",
      branchId: BRANCH_ID,
      title: "Duplicate account inquiry",
      companyName: "  acme   phase2 hotel ",
      contactName: "Other Contact",
      email: "other@acme-phase2.test",
      status: "Inquiry Open",
    },
  });
  const dupBefore = await counts();
  const dupError = await expectConversionError(
    () =>
      prisma.$transaction((tx) =>
        convertLeadInTransaction(tx, {
          leadId: dupLead.id,
          branchId: BRANCH_ID,
          userId: USER_ID,
          input: {},
        })
      ),
    409,
    "DUPLICATE_ACCOUNT",
    "duplicate account"
  );
  assert(
    (dupError.duplicates || []).some((d) => d.id === company.id && d.reasons.includes("name")),
    "duplicate account: reports matching account id and reason"
  );
  assertEqual(await counts(), dupBefore, "duplicate account: rolled back / no writes");
  const dupLeadAfter = await prisma.lead.findUniqueOrThrow({ where: { id: dupLead.id } });
  assertEqual(dupLeadAfter.convertedAt, null, "duplicate account: lead not converted");

  // confirmDuplicate creates a new account
  const dupConfirmed = await prisma.$transaction((tx) =>
    convertLeadInTransaction(tx, {
      leadId: dupLead.id,
      branchId: BRANCH_ID,
      userId: USER_ID,
      input: { confirmDuplicate: true },
    })
  );
  assertEqual(dupConfirmed.company.created, true, "confirmDuplicate: new company created");
  assert(dupConfirmed.company.id !== company.id, "confirmDuplicate: distinct account id");

  // Link existing company and reuse matching contact by email
  const linkLead = await prisma.lead.create({
    data: {
      id: "lead_it_link",
      branchId: BRANCH_ID,
      title: "Existing account inquiry",
      companyName: "Should be ignored",
      contactName: "Different Name",
      email: "jane@acme-phase2.test",
      phone: "+63 917 555 0100",
      status: "Inquiry Open",
    },
  });
  const linkBefore = await counts();
  const linked = await prisma.$transaction((tx) =>
    convertLeadInTransaction(tx, {
      leadId: linkLead.id,
      branchId: BRANCH_ID,
      userId: USER_ID,
      input: { companyId: company.id },
    })
  );
  assertEqual(linked.company.id, company.id, "link existing: uses existing company");
  assertEqual(linked.company.created, false, "link existing: company not created");
  assertEqual(linked.contact?.id, contact.id, "link existing: reuses contact by email");
  assertEqual(linked.contact?.created, false, "link existing: contact not created");
  assertEqual(linked.opportunity.status, "Bid Open", "link existing: default opportunity status");
  const linkAfter = await counts();
  assertEqual(linkAfter.companies, linkBefore.companies, "link existing: no new company");
  assertEqual(linkAfter.contacts, linkBefore.contacts, "link existing: no new contact");
  assertEqual(linkAfter.opportunities, linkBefore.opportunities + 1, "link existing: +1 opportunity");

  // Invalid status fails after company/contact steps and rolls back everything
  const badStatusLead = await prisma.lead.create({
    data: {
      id: "lead_it_badstatus",
      branchId: BRANCH_ID,
      title: "Bad status",
      companyName: "Rollback Bad Status Co",
      contactName: "Roll Back",
      email: "badstatus@rollback.test",
      status: "Inquiry Open",
    },
  });
  const badBefore = await counts();
  await expectConversionError(
    () =>
      prisma.$transaction((tx) =>
        convertLeadInTransaction(tx, {
          leadId: badStatusLead.id,
          branchId: BRANCH_ID,
          userId: USER_ID,
          input: { opportunity: { status: "Not A Real Status" } },
        })
      ),
    400,
    "INVALID_STATUS",
    "invalid opportunity status"
  );
  assertEqual(await counts(), badBefore, "invalid status: company/contact rollback");
  const badLeadAfter = await prisma.lead.findUniqueOrThrow({ where: { id: badStatusLead.id } });
  assertEqual(badLeadAfter.convertedAt, null, "invalid status: lead unchanged");

  // Contact that belongs to a different account -> 400 and rollback
  const otherCompany = await prisma.company.findUniqueOrThrow({ where: { id: dupConfirmed.company.id } });
  const linkOtherContactLead = await prisma.lead.create({
    data: {
      id: "lead_it_mismatch",
      branchId: BRANCH_ID,
      title: "Mismatch",
      companyName: "Mismatch Co",
      status: "Inquiry Open",
    },
  });
  assert(otherCompany.id !== company.id, "mismatch: distinct company exists");
  const mismatchBefore = await counts();
  await expectConversionError(
    () =>
      prisma.$transaction((tx) =>
        convertLeadInTransaction(tx, {
          leadId: linkOtherContactLead.id,
          branchId: BRANCH_ID,
          userId: USER_ID,
          input: { companyId: company.id, contactId: dupConfirmed.contact!.id },
        })
      ),
    400,
    "CONTACT_COMPANY_MISMATCH",
    "contact company mismatch"
  );
  assertEqual(await counts(), mismatchBefore, "contact mismatch: no writes");
  const mismatchLeadAfter = await prisma.lead.findUniqueOrThrow({
    where: { id: linkOtherContactLead.id },
  });
  assertEqual(mismatchLeadAfter.convertedAt, null, "contact mismatch: lead unchanged");

  // Invalid company -> 400 INVALID_COMPANY
  await expectConversionError(
    () =>
      prisma.$transaction((tx) =>
        convertLeadInTransaction(tx, {
          leadId: linkOtherContactLead.id,
          branchId: BRANCH_ID,
          userId: USER_ID,
          input: { companyId: "does-not-exist" },
        })
      ),
    400,
    "INVALID_COMPANY",
    "invalid company"
  );

  // ---------------------------------------------------------------------
  // 3. Convert atomicity with injected failure after every step
  // ---------------------------------------------------------------------
  const steps = ["company", "contact", "opportunity", "lead", "outbox"] as const;
  for (const [index, step] of steps.entries()) {
    const lead = await prisma.lead.create({
      data: {
        id: `lead_it_rollback_${step}`,
        branchId: BRANCH_ID,
        title: `Rollback ${step}`,
        companyName: `Rollback ${step} Co`,
        contactName: `Rollback ${step} Contact`,
        email: `rollback-${step}@rollback.test`,
        phone: `0917555${String(index).padStart(4, "0")}`,
        status: "Inquiry Open",
      },
    });
    const activity = await prisma.activity.create({
      data: {
        id: `act_it_rollback_${step}`,
        branchId: BRANCH_ID,
        leadId: lead.id,
        type: "Call",
        category: "call",
        status: "Completed",
        description: `Rollback activity ${step}`,
      },
    });
    const before = await counts();
    try {
      await prisma.$transaction((tx) =>
        convertLeadInTransaction(tx, {
          leadId: lead.id,
          branchId: BRANCH_ID,
          userId: USER_ID,
          input: { opportunity: { estimatedValue: "999.99" } },
          onStep: (current) => {
            if (current === step) throw new Error(`INJECTED_FAILURE_AFTER_${current}`);
          },
        })
      );
      throw new Error(`ASSERT FAILED: injected failure after ${step} did not abort convert`);
    } catch (error) {
      assert(
        error instanceof Error && error.message === `INJECTED_FAILURE_AFTER_${step}`,
        `rollback ${step}: injected error surfaced`
      );
    }
    const after = await counts();
    assertEqual(after, before, `rollback after ${step}: all table counts unchanged`);
    const leadAfter = await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } });
    assertEqual(leadAfter.convertedAt, null, `rollback after ${step}: lead not converted`);
    assertEqual(leadAfter.convertedOpportunityId, null, `rollback after ${step}: no opportunity link`);
    assertEqual(leadAfter.status, "Inquiry Open", `rollback after ${step}: lead status unchanged`);
    assertEqual(leadAfter.version, 1, `rollback after ${step}: lead version unchanged`);
    const activityAfter = await prisma.activity.findUniqueOrThrow({ where: { id: activity.id } });
    assertEqual(activityAfter.opportunityId, null, `rollback after ${step}: activity not moved`);
    const leadOutbox = await prisma.eventOutbox.findUnique({
      where: { dedupeKey: `lead:${lead.id}:converted` },
    });
    assertEqual(leadOutbox, null, `rollback after ${step}: no outbox event`);
    assert(
      (await prisma.company.count({ where: { branchId: BRANCH_ID, name: `Rollback ${step} Co` } })) === 0,
      `rollback after ${step}: no company row`
    );
  }

  // ---------------------------------------------------------------------
  // 4. Duplicate matching against real DB + schema constraints
  // ---------------------------------------------------------------------
  const beta = await prisma.company.create({
    data: {
      id: "co_it_beta",
      branchId: BRANCH_ID,
      name: "Beta Builders Inc",
      registeredName: "Beta Builders Incorporated",
      tin: "111-222-333-000",
      email: "ops@beta.test",
      mobile1: "0917 700 0001",
      contacts: {
        create: {
          branchId: BRANCH_ID,
          firstName: "Ben",
          lastName: "Tan",
          email: "eng@beta.test",
          mobile: "0917 700 0002",
        },
      },
    },
  });

  const byName = await findCompanyDuplicates(BRANCH_ID, { name: " beta builders inc " });
  assert(byName.some((m) => m.id === beta.id && m.reasons.includes("name")), "duplicates: name match");
  const byTin = await findCompanyDuplicates(BRANCH_ID, { tin: "111222333000" });
  assert(byTin.some((m) => m.id === beta.id && m.reasons.includes("tin")), "duplicates: TIN match");
  const byContactEmail = await findCompanyDuplicates(BRANCH_ID, { email: "ENG@BETA.TEST" });
  assert(
    byContactEmail.some((m) => m.id === beta.id && m.reasons.includes("email")),
    "duplicates: contact email match"
  );
  const byContactPhone = await findCompanyDuplicates(BRANCH_ID, {
    phones: ["+63 917 700 0002"],
  });
  assert(
    byContactPhone.some((m) => m.id === beta.id && m.reasons.includes("phone")),
    "duplicates: contact phone match"
  );
  const excluded = await findCompanyDuplicates(
    BRANCH_ID,
    { name: "Beta Builders Inc" },
    { excludeCompanyId: beta.id }
  );
  assertEqual(excluded.length, 0, "duplicates: excludeCompanyId");

  // Account relationships (unique per from/to/role)
  const rel = await prisma.accountRelationship.create({
    data: {
      branchId: BRANCH_ID,
      fromCompanyId: beta.id,
      toCompanyId: company.id,
      role: "General Contractor",
      notes: "Works on Acme projects",
    },
  });
  assert(rel.id, "relationship: created");
  let relDuplicateRejected = false;
  try {
    await prisma.accountRelationship.create({
      data: {
        branchId: BRANCH_ID,
        fromCompanyId: beta.id,
        toCompanyId: company.id,
        role: "General Contractor",
      },
    });
  } catch {
    relDuplicateRejected = true;
  }
  assert(relDuplicateRejected, "relationship: duplicate from/to/role rejected");

  // Opportunity contact role (unique per opportunity/contact/role)
  const role = await prisma.opportunityContactRole.create({
    data: {
      branchId: BRANCH_ID,
      opportunityId: opportunity.id,
      contactId: contact.id,
      role: "Decision Maker",
      isPrimary: true,
    },
  });
  assert(role.id, "contact role: created");
  let roleDuplicateRejected = false;
  try {
    await prisma.opportunityContactRole.create({
      data: {
        branchId: BRANCH_ID,
        opportunityId: opportunity.id,
        contactId: contact.id,
        role: "Decision Maker",
      },
    });
  } catch {
    roleDuplicateRejected = true;
  }
  assert(roleDuplicateRejected, "contact role: duplicate opportunity/contact/role rejected");

  // Competitor register (unique branch+name)
  const competitor = await prisma.competitor.create({
    data: {
      branchId: BRANCH_ID,
      name: "Rival HVAC Corp",
      brandsCarried: "RivalAir",
      typicalPricing: "Mid",
    },
  });
  assert(competitor.id, "competitor: created");
  let competitorDuplicateRejected = false;
  try {
    await prisma.competitor.create({
      data: { branchId: BRANCH_ID, name: "Rival HVAC Corp" },
    });
  } catch {
    competitorDuplicateRejected = true;
  }
  assert(competitorDuplicateRejected, "competitor: duplicate name in branch rejected");

  // ---------------------------------------------------------------------
  // 5. Semantic resolution + outbox consumers against real DB
  // ---------------------------------------------------------------------
  const opportunityDefs: StatusLike[] = await prisma.statusDefinition.findMany({
    where: { branchId: BRANCH_ID, type: "opportunity", isActive: true },
    select: { name: true, semantic: true, probability: true },
  });
  const leadDefs: StatusLike[] = await prisma.statusDefinition.findMany({
    where: { branchId: BRANCH_ID, type: "lead", isActive: true },
    select: { name: true, semantic: true, probability: true },
  });
  assertEqual(resolveStatusSemantic("Bid Awarded", opportunityDefs), "won", "semantics: won");
  assertEqual(resolveStatusSemantic("Bid Declined", opportunityDefs), "lost", "semantics: lost");
  assertEqual(resolveStatusSemantic("Bid Open", opportunityDefs), "open", "semantics: open");
  assert(isWonSemantic(resolveStatusSemantic("Bid Awarded", opportunityDefs)), "semantics: isWon");
  assert(isLostSemantic(resolveStatusSemantic("Bid Declined", opportunityDefs)), "semantics: isLost");
  assertEqual(statusProbability("Bid Awarded", opportunityDefs), 100, "semantics: won probability");
  assertEqual(statusProbability("Bid Negotiation", opportunityDefs), 70, "semantics: configured probability");
  assertEqual(resolveStatusSemantic("Inquiry Drop", leadDefs), "disqualified", "semantics: disqualified");
  assertEqual(resolveStatusSemantic("Inquiry Converted", leadDefs), "converted", "semantics: converted");
  assertEqual(resolveStatusSemantic("Unknown Stage", leadDefs), "open", "semantics: unknown → open");

  // Clear outbox so cycle assertions are deterministic for this branch.
  await prisma.eventOutbox.deleteMany({ where: { branchId: BRANCH_ID } });

  const now = new Date("2026-12-17T04:00:00.000Z");
  const staleDate = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);
  const staleLead = await prisma.lead.create({
    data: {
      id: "lead_it_stale",
      branchId: BRANCH_ID,
      title: "Stale open inquiry",
      companyName: "Stale Co",
      companyId: company.id,
      status: "Inquiry Open",
      assignedTo: "Tester",
    },
  });
  const staleDroppedLead = await prisma.lead.create({
    data: {
      id: "lead_it_stale_dropped",
      branchId: BRANCH_ID,
      companyName: "Dropped Co",
      status: "Inquiry Drop",
    },
  });
  await prisma.$executeRaw`UPDATE "leads" SET "updated_at" = ${staleDate} WHERE "id" IN (${staleLead.id}, ${staleDroppedLead.id})`;

  const bidOpen = await prisma.opportunity.create({
    data: {
      id: "opp_it_bid_open",
      branchId: BRANCH_ID,
      companyId: company.id,
      status: "Bid Open",
      bidDeadline: new Date("2026-12-20T00:00:00.000Z"),
      ownerId: USER_ID,
      assignedTo: "Tester",
    },
  });
  await prisma.opportunity.create({
    data: {
      id: "opp_it_bid_won",
      branchId: BRANCH_ID,
      companyId: company.id,
      status: "Bid Awarded",
      bidDeadline: new Date("2026-12-20T00:00:00.000Z"),
      ownerId: USER_ID,
    },
  });

  const scheduled = await scheduleDealSpineEvents({
    client: prisma,
    now,
    staleLeadDays: 7,
    bidReminderDays: 7,
  });
  assertEqual(scheduled.scheduledLeadTasks, 1, "outbox schedule: only open stale lead scheduled");
  assertEqual(scheduled.scheduledBidReminders, 1, "outbox schedule: only open bid reminder scheduled");

  const staleKey = `lead:${staleLead.id}:stale:2026-12-17`;
  const bidKey = `opportunity:${bidOpen.id}:bid_deadline:2026-12-20`;
  const staleEvent = await prisma.eventOutbox.findUnique({ where: { dedupeKey: staleKey } });
  const bidEvent = await prisma.eventOutbox.findUnique({ where: { dedupeKey: bidKey } });
  assert(staleEvent, "outbox schedule: stale lead event");
  assert(bidEvent, "outbox schedule: bid deadline event");
  assertEqual(
    await prisma.eventOutbox.count({ where: { dedupeKey: `lead:${staleDroppedLead.id}:stale:2026-12-17` } }),
    0,
    "outbox schedule: disqualified lead not scheduled"
  );
  assertEqual(
    await prisma.eventOutbox.count({ where: { dedupeKey: "opportunity:opp_it_bid_won:bid_deadline:2026-12-20" } }),
    0,
    "outbox schedule: won opportunity not scheduled"
  );
  const scheduleAgain = await scheduleDealSpineEvents({
    client: prisma,
    now,
    staleLeadDays: 7,
    bidReminderDays: 7,
  });
  assertEqual(scheduleAgain.scheduledLeadTasks, 1, "outbox schedule re-run: same attempt count");
  assertEqual(
    await prisma.eventOutbox.count({ where: { branchId: BRANCH_ID } }),
    2,
    "outbox schedule re-run: still two unique events"
  );
  assertEqual(
    (bidEvent.payload as Record<string, unknown>).assigneeId,
    USER_ID,
    "outbox schedule: bid reminder assigneeId from owner"
  );

  const processed = await processPendingOutboxEvents({ client: prisma });
  assertEqual(processed.published, 2, "outbox process: publishes both events");
  assertEqual(processed.activitiesCreated, 2, "outbox process: creates two activities");

  const staleActivityId = `obx_${createHash("sha1").update(staleKey).digest("hex").slice(0, 24)}`;
  const bidActivityId = `obx_${createHash("sha1").update(bidKey).digest("hex").slice(0, 24)}`;
  const staleActivity = await prisma.activity.findUnique({ where: { id: staleActivityId } });
  const bidActivity = await prisma.activity.findUnique({ where: { id: bidActivityId } });
  assert(staleActivity, "outbox process: stale task materialized");
  assertEqual(staleActivity.category, "task", "outbox process: stale task category");
  assertEqual(staleActivity.status, ACTIVITY_STATUSES[0], "outbox process: stale task status");
  assertEqual(staleActivity.leadId, staleLead.id, "outbox process: stale task leadId");
  assertEqual(staleActivity.companyId, company.id, "outbox process: stale task companyId");
  assert(bidActivity, "outbox process: bid reminder materialized");
  assertEqual(bidActivity.opportunityId, bidOpen.id, "outbox process: bid reminder opportunityId");
  assertEqual(bidActivity.assigneeId, USER_ID, "outbox process: bid reminder assigneeId");
  assertEqual(
    bidActivity.dueDate?.toISOString(),
    "2026-12-20T00:00:00.000Z",
    "outbox process: bid reminder due date"
  );

  const processedAgain = await processPendingOutboxEvents({ client: prisma });
  assertEqual(processedAgain.published, 0, "outbox process re-run: nothing pending");
  assertEqual(processedAgain.activitiesCreated, 0, "outbox process re-run: no duplicate activity");
  const outboxAudits = await prisma.auditLog.count({
    where: { branchId: BRANCH_ID, action: "OUTBOX_PUBLISH", entity: "EventOutbox" },
  });
  assertEqual(outboxAudits, 2, "outbox process: OUTBOX_PUBLISH audits");

  console.log(`PHASE 2 INTEGRATION OK: ${checks} assertions passed`);
}

main()
  .catch((error) => {
    console.error("PHASE 2 INTEGRATION FAILED:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await cleanupBranch();
    } catch (error) {
      console.error("Cleanup failed:", error);
    }
    await prisma.$disconnect();
    await pool.end();
  });
