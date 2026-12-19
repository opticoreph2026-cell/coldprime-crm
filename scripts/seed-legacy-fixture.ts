import "dotenv/config";
import pg from "pg";

/**
 * CI/local migration rehearsal fixture for Phase 2 (021_phase2_deal_spine.sql).
 *
 * Inserts synthetic pre-021 rows (legacy leads, documents linked to them,
 * audit logs, import batch, activities, projects, status definitions and
 * outbox rows) so scripts/reconcile-phase2-migration.ts can prove the rename
 * preserves every row, id, amount and document link.
 *
 * Only synthetic data is inserted. The script refuses non-local hosts and
 * requires CI=true or ALLOW_LEGACY_FIXTURE=1. It also requires the pre-021
 * schema shape (after migrations 014-020, before 021).
 */

const BRANCH_ALPHA = "branch_fixture_alpha";
const BRANCH_BETA = "branch_fixture_beta";
const USER_ALPHA = "user_fixture_alpha";
const USER_BETA = "user_fixture_beta";
const COMPANY_ALPHA = "co_fixture_alpha_1";
const COMPANY_ALPHA_DELETED = "co_fixture_alpha_deleted";
const COMPANY_BETA = "co_fixture_beta_1";
const CONTACT_ALPHA = "ct_fixture_alpha_1";
const CONTACT_BETA = "ct_fixture_beta_1";
const PROJECT_ALPHA = "prj_fixture_alpha_1";
const IMPORT_BATCH = "imp_fixture_legacy_1";
const EVENT_OUTBOX = "event_fixture_legacy_1";
const DOC_SEQ = "docseq_fixture_legacy_1";
const RATE_LIMIT_KEY = "fixture:legacy:rate";

const LEAD_ALPHA_NEW = "lead_fixture_alpha_new";
const LEAD_ALPHA_WON = "lead_fixture_alpha_won";
const LEAD_ALPHA_LOST = "lead_fixture_alpha_lost";
const LEAD_ALPHA_DELETED = "lead_fixture_alpha_deleted";
const LEAD_ALPHA_NULL = "lead_fixture_alpha_null";
const LEAD_BETA_QUOTED = "lead_fixture_beta_quoted";
const LEAD_BETA_CUSTOM = "lead_fixture_beta_custom";

const DOC_ALPHA_QUOTE = "doc_fixture_alpha_quote";
const DOC_ALPHA_CONTRACT = "doc_fixture_alpha_contract";
const DOC_BETA_PROPOSAL = "doc_fixture_beta_proposal";
const DOC_COMPANY_ONLY = "doc_fixture_company_only";

const ACTIVITY_ALPHA = "act_fixture_alpha_call";
const ACTIVITY_BETA = "act_fixture_beta_visit";
const AUDIT_LEAD_CREATE = "audit_fixture_lead_create";
const AUDIT_LEAD_STATUS = "audit_fixture_lead_status";
const AUDIT_COMPANY = "audit_fixture_company";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const FIXED_TIME = "2026-11-30T08:00:00.000Z";

function cfg() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is required");
  const url = new URL(raw);
  const sslmode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  return {
    host: url.hostname,
    connectionString: url.toString(),
    ssl: sslmode === "disable" ? false : { rejectUnauthorized: false },
  };
}

async function tableExists(client: pg.Client, table: string): Promise<boolean> {
  const res = await client.query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1`,
    [table]
  );
  return (res.rowCount ?? 0) > 0;
}

async function columnExists(client: pg.Client, table: string, column: string): Promise<boolean> {
  const res = await client.query(
    `SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
    [table, column]
  );
  return (res.rowCount ?? 0) > 0;
}

async function insertRow(
  client: pg.Client,
  table: string,
  row: Record<string, unknown>
): Promise<void> {
  const columns = Object.keys(row);
  const sql = `INSERT INTO "${table}" (${columns
    .map((column) => `"${column}"`)
    .join(", ")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(", ")})`;
  const values = columns.map((column) => {
    const value = row[column];
    if (value !== null && typeof value === "object" && !(value instanceof Date)) {
      return JSON.stringify(value);
    }
    return value;
  });
  await client.query(sql, values);
}

async function deleteByIds(client: pg.Client, table: string, ids: string[]): Promise<void> {
  await client.query(`DELETE FROM "${table}" WHERE "id" = ANY($1::text[])`, [ids]);
}

const LEAD_IDS = [
  LEAD_ALPHA_NEW,
  LEAD_ALPHA_WON,
  LEAD_ALPHA_LOST,
  LEAD_ALPHA_DELETED,
  LEAD_ALPHA_NULL,
  LEAD_BETA_QUOTED,
  LEAD_BETA_CUSTOM,
];

function statusId(branchId: string, type: string, name: string): string {
  return `sd_fixture_${branchId.replace(/^branch_fixture_/, "")}_${type}_${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")}`;
}

const LEGACY_PIPELINE_STATUSES = [
  "New",
  "Contacted",
  "Quotation Sent",
  "Won",
  "Lost",
  "On Hold",
  "Nurture",
  "Site Survey",
];

const OTHER_STATUSES = [
  { type: "company", name: "Active" },
  { type: "project", name: "Ongoing" },
  { type: "activity", name: "Phone Call" },
  { type: "industry", name: "Hotel" },
];

function fixtureStatusDefinitions(): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = [];
  for (const branchId of [BRANCH_ALPHA, BRANCH_BETA]) {
    for (const [index, name] of LEGACY_PIPELINE_STATUSES.entries()) {
      rows.push({
        id: statusId(branchId, "lead", name),
        branch_id: branchId,
        name,
        type: "lead",
        sortOrder: (index + 1) * 10,
        isActive: true,
        created_at: FIXED_TIME,
        updated_at: FIXED_TIME,
      });
    }
    // Pre-existing type "opportunity" row (semantic null before migration).
    rows.push({
      id: statusId(branchId, "opportunity", "Legacy Opportunity Stage"),
      branch_id: branchId,
      name: "Legacy Opportunity Stage",
      type: "opportunity",
      sortOrder: 5,
      isActive: true,
      created_at: FIXED_TIME,
      updated_at: FIXED_TIME,
    });
    for (const entry of OTHER_STATUSES) {
      rows.push({
        id: statusId(branchId, entry.type, entry.name),
        branch_id: branchId,
        name: entry.name,
        type: entry.type,
        sortOrder: 0,
        isActive: true,
        created_at: FIXED_TIME,
        updated_at: FIXED_TIME,
      });
    }
  }
  return rows;
}

async function main() {
  const config = cfg();
  const explicit = process.env.ALLOW_LEGACY_FIXTURE === "1";
  if (!LOCAL_HOSTS.has(config.host)) {
    throw new Error(
      `Refusing to seed synthetic legacy fixture against non-local host "${config.host}"`
    );
  }
  if (process.env.CI !== "true" && !explicit) {
    throw new Error(
      "Refusing to seed synthetic legacy fixture outside CI. Set ALLOW_LEGACY_FIXTURE=1 for an ephemeral local database."
    );
  }

  const client = new pg.Client({ connectionString: config.connectionString, ssl: config.ssl });
  await client.connect();

  try {
    const pre021 =
      (await tableExists(client, "leads")) &&
      !(await tableExists(client, "opportunities")) &&
      !(await columnExists(client, "status_definitions", "semantic")) &&
      (await columnExists(client, "documents", "lead_id")) &&
      (await columnExists(client, "leads", "version")) &&
      (await columnExists(client, "leads", "deleted_at"));
    if (!pre021) {
      throw new Error(
        "Legacy fixture requires the pre-021 schema (after migrations 014-020, before 021)"
      );
    }

    await client.query("BEGIN");
    try {
      // Idempotent cleanup of any prior fixture rows.
      await deleteByIds(client, "documents", [
        DOC_ALPHA_QUOTE,
        DOC_ALPHA_CONTRACT,
        DOC_BETA_PROPOSAL,
        DOC_COMPANY_ONLY,
      ]);
      await deleteByIds(client, "activities", [ACTIVITY_ALPHA, ACTIVITY_BETA]);
      await deleteByIds(client, "audit_logs", [AUDIT_LEAD_CREATE, AUDIT_LEAD_STATUS, AUDIT_COMPANY]);
      await deleteByIds(client, "leads", LEAD_IDS);
      await deleteByIds(client, "projects", [PROJECT_ALPHA]);
      await deleteByIds(client, "import_batches", [IMPORT_BATCH]);
      await deleteByIds(client, "EventOutbox", [EVENT_OUTBOX]);
      await deleteByIds(client, "document_sequences", [DOC_SEQ]);
      await client.query(`DELETE FROM "RateLimit" WHERE "key" = $1`, [RATE_LIMIT_KEY]);
      await deleteByIds(client, "contacts", [CONTACT_ALPHA, CONTACT_BETA]);
      await deleteByIds(client, "companies", [COMPANY_ALPHA, COMPANY_ALPHA_DELETED, COMPANY_BETA]);
      await deleteByIds(
        client,
        "status_definitions",
        fixtureStatusDefinitions().map((row) => String(row.id))
      );
      await deleteByIds(client, "users", [USER_ALPHA, USER_BETA]);
      await deleteByIds(client, "branches", [BRANCH_ALPHA, BRANCH_BETA]);

      // Branches and users.
      await insertRow(client, "branches", {
        id: BRANCH_ALPHA,
        name: "Legacy Fixture Alpha",
        slug: "legacy-fixture-alpha",
        domain: "legacy-fixture-alpha.test",
        is_active: true,
        created_at: FIXED_TIME,
      });
      await insertRow(client, "branches", {
        id: BRANCH_BETA,
        name: "Legacy Fixture Beta",
        slug: "legacy-fixture-beta",
        domain: "legacy-fixture-beta.test",
        is_active: true,
        created_at: FIXED_TIME,
      });
      await insertRow(client, "users", {
        id: USER_ALPHA,
        email: "legacy-fixture-alpha@coldprime.test",
        name: "Fixture Alpha Staff",
        password: "synthetic-fixture-not-a-login",
        role: "STAFF",
        branch_id: BRANCH_ALPHA,
        signature_email: "Fixture Alpha Staff <fixture-alpha@coldprime.test>",
        is_active: true,
        created_at: FIXED_TIME,
        updated_at: FIXED_TIME,
      });
      await insertRow(client, "users", {
        id: USER_BETA,
        email: "legacy-fixture-beta@coldprime.test",
        name: "Fixture Beta Staff",
        password: "synthetic-fixture-not-a-login",
        role: "STAFF",
        branch_id: BRANCH_BETA,
        is_active: true,
        created_at: FIXED_TIME,
        updated_at: FIXED_TIME,
      });

      // Companies (including one soft-deleted) and contacts.
      await insertRow(client, "companies", {
        id: COMPANY_ALPHA,
        branch_id: BRANCH_ALPHA,
        name: "Fixture Alpha Hotel",
        type: "HOSPITALITY",
        industry: "Hotel",
        accreditation_status: "DOCUMENTS_SUBMITTED",
        accreditation_submitted_at: "2026-10-02T08:00:00.000Z",
        outreach_status: "EMAILED",
        last_emailed_at: "2026-11-01T08:00:00.000Z",
        address: "1 Synthetic Way, Cebu City",
        email: "fixture-alpha@example.invalid",
        mobile1: "09170000001",
        status: "Active",
        source: "Synthetic fixture",
        version: 2,
        deleted_at: null,
        created_at: FIXED_TIME,
        updated_at: FIXED_TIME,
      });
      await insertRow(client, "companies", {
        id: COMPANY_ALPHA_DELETED,
        branch_id: BRANCH_ALPHA,
        name: "Fixture Alpha Archived",
        type: "OTHER",
        industry: "Other",
        accreditation_status: "NOT_STARTED",
        status: "Inactive",
        version: 3,
        deleted_at: "2026-11-15T00:00:00.000Z",
        created_at: FIXED_TIME,
        updated_at: FIXED_TIME,
      });
      await insertRow(client, "companies", {
        id: COMPANY_BETA,
        branch_id: BRANCH_BETA,
        name: "Fixture Beta Resort",
        type: "HOSPITALITY",
        industry: "Hotel",
        accreditation_status: "NOT_STARTED",
        email: "fixture-beta@example.invalid",
        mobile1: "09170000002",
        status: "Active",
        source: "Synthetic fixture",
        version: 1,
        deleted_at: null,
        created_at: FIXED_TIME,
        updated_at: FIXED_TIME,
      });
      await insertRow(client, "contacts", {
        id: CONTACT_ALPHA,
        branch_id: BRANCH_ALPHA,
        companyId: COMPANY_ALPHA,
        firstName: "Ana",
        lastName: "Fixture",
        position: "Facilities Manager",
        email: "ana.fixture@example.invalid",
        mobile: "09170000011",
        email_opt_out: true,
        email_opt_out_at: "2026-11-02T08:00:00.000Z",
        status: "Active",
        version: 1,
        deleted_at: null,
        created_at: FIXED_TIME,
        updated_at: FIXED_TIME,
      });
      await insertRow(client, "contacts", {
        id: CONTACT_BETA,
        branch_id: BRANCH_BETA,
        companyId: COMPANY_BETA,
        firstName: "Ben",
        lastName: "Fixture",
        position: "Purchasing Head",
        email: "ben.fixture@example.invalid",
        mobile: "09170000012",
        status: "Active",
        version: 1,
        deleted_at: null,
        created_at: FIXED_TIME,
        updated_at: FIXED_TIME,
      });

      // Supporting legacy rows whose counts must survive the migration.
      await insertRow(client, "projects", {
        id: PROJECT_ALPHA,
        branch_id: BRANCH_ALPHA,
        companyId: COMPANY_ALPHA,
        projectName: "Fixture Alpha Chiller Retrofit",
        status: "Ongoing",
        contactId: CONTACT_ALPHA,
        assignedTo: "Fixture Alpha Staff",
        source: "Synthetic fixture",
        version: 1,
        deleted_at: null,
        created_at: FIXED_TIME,
        updated_at: FIXED_TIME,
      });
      await insertRow(client, "import_batches", {
        id: IMPORT_BATCH,
        branch_id: BRANCH_ALPHA,
        filename: "synthetic-legacy-fixture.xlsx",
        sheetName: "Synthetic",
        totalRows: 7,
        importedRows: 7,
        skippedRows: 0,
        errorRows: 0,
        status: "completed",
        created_at: FIXED_TIME,
      });
      await insertRow(client, "EventOutbox", {
        id: EVENT_OUTBOX,
        branch_id: BRANCH_ALPHA,
        event_type: "fixture.legacy",
        payload: { synthetic: true },
        dedupe_key: "fixture:legacy:event",
        status: "published",
        created_at: FIXED_TIME,
        published_at: FIXED_TIME,
      });
      await insertRow(client, "document_sequences", {
        id: DOC_SEQ,
        key: "quote:FIXTURE",
        branch_id: BRANCH_ALPHA,
        prefix: "FIX",
        last_number: 7,
        pad_width: 4,
        description: "Synthetic fixture sequence",
        updated_at: FIXED_TIME,
      });
      await client.query(
        `INSERT INTO "RateLimit" ("key", "count", "expires_at") VALUES ($1, $2, $3)`,
        [RATE_LIMIT_KEY, 1, FIXED_TIME]
      );

      // Legacy leads (pre-021) with varied statuses, branches, nulls and a
      // soft-deleted row. Amounts are synthetic round figures.
      const leadRows: Array<Record<string, unknown>> = [
        {
          id: LEAD_ALPHA_NEW,
          branch_id: BRANCH_ALPHA,
          company_id: COMPANY_ALPHA,
          contact_id: CONTACT_ALPHA,
          source: "Referral",
          industry: "Hotel",
          type: "PROJECT_BID",
          status: "New",
          priority: "High",
          estimatedValue: "125000.50",
          lastContactDate: "2026-11-20T09:00:00.000Z",
          nextFollowUp: "2026-12-05T09:00:00.000Z",
          assignedTo: "Fixture Alpha Staff",
          notes: "Synthetic legacy inspection lead",
          version: 2,
          deleted_at: null,
          date_added: "2026-11-10T08:00:00.000Z",
          created_at: "2026-11-10T08:00:00.000Z",
          updated_at: "2026-11-20T09:00:00.000Z",
        },
        {
          id: LEAD_ALPHA_WON,
          branch_id: BRANCH_ALPHA,
          company_id: COMPANY_ALPHA,
          contact_id: CONTACT_ALPHA,
          source: "Accreditation",
          industry: "Hotel",
          type: "ACCREDITATION",
          status: "Won",
          priority: "Medium",
          estimatedValue: "98000.00",
          assignedTo: "Fixture Alpha Staff",
          notes: "Synthetic awarded accreditation",
          version: 4,
          deleted_at: null,
          date_added: "2026-10-01T08:00:00.000Z",
          created_at: "2026-10-01T08:00:00.000Z",
          updated_at: "2026-11-25T08:00:00.000Z",
        },
        {
          id: LEAD_ALPHA_LOST,
          branch_id: BRANCH_ALPHA,
          company_id: COMPANY_ALPHA,
          source: "Outbound",
          industry: "Hotel",
          type: "DESIGN_PARTNERSHIP",
          status: "Lost",
          priority: "Low",
          estimatedValue: "50000.25",
          assignedTo: "Fixture Alpha Staff",
          notes: "Synthetic lost lead",
          version: 3,
          deleted_at: null,
          date_added: "2026-09-15T08:00:00.000Z",
          created_at: "2026-09-15T08:00:00.000Z",
          updated_at: "2026-11-01T08:00:00.000Z",
        },
        {
          id: LEAD_ALPHA_DELETED,
          branch_id: BRANCH_ALPHA,
          company_id: COMPANY_ALPHA_DELETED,
          source: "Walk-in",
          industry: "Other",
          type: "PROJECT_BID",
          status: "Negotiation",
          priority: "Medium",
          estimatedValue: "1000.00",
          notes: "Synthetic soft-deleted lead",
          version: 1,
          deleted_at: "2026-11-18T00:00:00.000Z",
          date_added: "2026-08-01T08:00:00.000Z",
          created_at: "2026-08-01T08:00:00.000Z",
          updated_at: "2026-11-18T00:00:00.000Z",
        },
        {
          id: LEAD_ALPHA_NULL,
          branch_id: BRANCH_ALPHA,
          company_id: COMPANY_ALPHA,
          contact_id: null,
          source: null,
          industry: null,
          type: "DESIGN_PARTNERSHIP",
          status: "Nurture",
          priority: "Low",
          estimatedValue: null,
          notes: null,
          version: 1,
          deleted_at: null,
          date_added: "2026-07-01T08:00:00.000Z",
          created_at: "2026-07-01T08:00:00.000Z",
          updated_at: "2026-07-01T08:00:00.000Z",
        },
        {
          id: LEAD_BETA_QUOTED,
          branch_id: BRANCH_BETA,
          company_id: COMPANY_BETA,
          contact_id: CONTACT_BETA,
          source: "Referral",
          industry: "Hotel",
          type: "PROJECT_BID",
          status: "Quotation Sent",
          priority: "High",
          estimatedValue: "75000.75",
          assignedTo: "Fixture Beta Staff",
          notes: "Synthetic beta quotation",
          version: 2,
          deleted_at: null,
          date_added: "2026-11-05T08:00:00.000Z",
          created_at: "2026-11-05T08:00:00.000Z",
          updated_at: "2026-11-22T08:00:00.000Z",
        },
        {
          id: LEAD_BETA_CUSTOM,
          branch_id: BRANCH_BETA,
          company_id: COMPANY_BETA,
          contact_id: null,
          source: "Event",
          industry: "Hotel",
          type: "PROJECT_BID",
          status: "Site Survey",
          priority: "Medium",
          estimatedValue: "42000.00",
          assignedTo: "Fixture Beta Staff",
          notes: "Synthetic custom-status lead",
          version: 1,
          deleted_at: null,
          date_added: "2026-11-12T08:00:00.000Z",
          created_at: "2026-11-12T08:00:00.000Z",
          updated_at: "2026-11-12T08:00:00.000Z",
        },
      ];
      for (const lead of leadRows) await insertRow(client, "leads", lead);

      // Documents linked to legacy leads (plus one company-only document).
      const documents: Array<Record<string, unknown>> = [
        {
          id: DOC_ALPHA_QUOTE,
          branch_id: BRANCH_ALPHA,
          company_id: COMPANY_ALPHA,
          lead_id: LEAD_ALPHA_NEW,
          category: "Quotation",
          file_name: "fixture-quote.pdf",
          file_url: "https://example.invalid/fixture/quote.pdf",
          created_at: FIXED_TIME,
        },
        {
          id: DOC_ALPHA_CONTRACT,
          branch_id: BRANCH_ALPHA,
          company_id: COMPANY_ALPHA,
          lead_id: LEAD_ALPHA_WON,
          category: "Contract",
          file_name: "fixture-contract.pdf",
          file_url: "https://example.invalid/fixture/contract.pdf",
          created_at: FIXED_TIME,
        },
        {
          id: DOC_BETA_PROPOSAL,
          branch_id: BRANCH_BETA,
          company_id: COMPANY_BETA,
          lead_id: LEAD_BETA_QUOTED,
          category: "Proposal",
          file_name: "fixture-proposal.pdf",
          file_url: "https://example.invalid/fixture/proposal.pdf",
          created_at: FIXED_TIME,
        },
        {
          id: DOC_COMPANY_ONLY,
          branch_id: BRANCH_ALPHA,
          company_id: COMPANY_ALPHA,
          lead_id: null,
          category: "Company Profile",
          file_name: "fixture-company-profile.pdf",
          file_url: "https://example.invalid/fixture/company-profile.pdf",
          created_at: FIXED_TIME,
        },
      ];
      for (const document of documents) await insertRow(client, "documents", document);

      // Legacy activities (no Phase 2 columns yet).
      await insertRow(client, "activities", {
        id: ACTIVITY_ALPHA,
        branch_id: BRANCH_ALPHA,
        companyId: COMPANY_ALPHA,
        contactId: CONTACT_ALPHA,
        type: "Phone Call",
        date: FIXED_TIME,
        performedBy: "Fixture Alpha Staff",
        performed_by_id: USER_ALPHA,
        description: "Synthetic legacy call",
        created_at: FIXED_TIME,
      });
      await insertRow(client, "activities", {
        id: ACTIVITY_BETA,
        branch_id: BRANCH_BETA,
        companyId: COMPANY_BETA,
        contactId: CONTACT_BETA,
        type: "Site Visit",
        date: FIXED_TIME,
        performedBy: "Fixture Beta Staff",
        performed_by_id: USER_BETA,
        description: "Synthetic legacy site visit",
        created_at: FIXED_TIME,
      });

      // Audit history referencing legacy lead ids and ImportBatch provenance.
      await insertRow(client, "audit_logs", {
        id: AUDIT_LEAD_CREATE,
        user_id: USER_ALPHA,
        branch_id: BRANCH_ALPHA,
        action: "CREATE",
        entity: "lead",
        entity_id: LEAD_ALPHA_NEW,
        details: { importedFrom: IMPORT_BATCH, synthetic: true },
        created_at: FIXED_TIME,
      });
      await insertRow(client, "audit_logs", {
        id: AUDIT_LEAD_STATUS,
        user_id: USER_ALPHA,
        branch_id: BRANCH_ALPHA,
        action: "STATUS_CHANGE",
        entity: "lead",
        entity_id: LEAD_ALPHA_WON,
        details: { from: "Negotiation", to: "Won", synthetic: true },
        created_at: FIXED_TIME,
      });
      await insertRow(client, "audit_logs", {
        id: AUDIT_COMPANY,
        user_id: USER_ALPHA,
        branch_id: BRANCH_ALPHA,
        action: "UPDATE",
        entity: "company",
        entity_id: COMPANY_ALPHA,
        details: { synthetic: true },
        created_at: FIXED_TIME,
      });

      for (const status of fixtureStatusDefinitions()) {
        await insertRow(client, "status_definitions", status);
      }

      // Match production's pre-021 physical shape: the live database kept
      // the earlier schema push's camelCase relation columns and legacy
      // leads_* index names. 021 must normalize these during the rename.
      await client.query(`ALTER TABLE "leads" RENAME COLUMN "company_id" TO "companyId"`);
      await client.query(`ALTER TABLE "leads" RENAME COLUMN "contact_id" TO "contactId"`);
      await client.query(`
        DO $$
        DECLARE r record;
        BEGIN
          FOR r IN
            SELECT indexname FROM pg_indexes
            WHERE schemaname = 'public' AND tablename = 'leads'
              AND left(indexname, 14) = 'opportunities_'
          LOOP
            EXECUTE format(
              'ALTER INDEX %I RENAME TO %I',
              r.indexname,
              'leads_' || substr(r.indexname, 15)
            );
          END LOOP;
        END $$;
      `);
      await client.query(`ALTER INDEX "leads_company_id_idx" RENAME TO "idx_leads_company_id"`);

      await client.query("COMMIT");
      console.log(
        `Legacy fixture seeded: 2 branches, 3 companies, 2 contacts, ${leadRows.length} legacy leads, ` +
          `${documents.length} documents, 2 activities, 3 audit logs, 1 import batch, 3 supporting rows`
      );
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
