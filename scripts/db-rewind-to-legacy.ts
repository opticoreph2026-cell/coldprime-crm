import "dotenv/config";
import pg from "pg";

/**
 * CI-only: rewind an ephemeral Postgres database from the current Prisma
 * schema to the legacy shape migrations are rehearsed against.
 *
 * `prisma db push` creates the final schema, so for 014-021 this script removes
 * the tables/columns added since 014. For the release B restructure (022) it
 * also restores the pre-022 legacy shape that the final schema no longer has:
 * the email subsystem tables/type, LeadType.ACCREDITATION, and the Company /
 * Contact / User fields 022 removes. That way 022 is rehearsed from legacy
 * state instead of as a no-op.
 *
 * This script is deliberately destructive. It refuses to run against a
 * non-local database unless ALLOW_DESTRUCTIVE_LEGACY_REWIND=1, and it refuses
 * to run outside CI unless that same explicit override is present.
 */

const LEGACY_TABLES = [
  "saved_views",
  "document_sequences",
  "EventOutbox",
  "RateLimit",
  // Phase 1a (020) tables are also rewound so the additive migration is
  // rehearsed from absence, not applied as a no-op on a post-push schema.
  "permission_sets",
  "permission_set_capabilities",
  "user_permission_sets",
  // Phase 2 (021) tables. "leads" is dropped separately below; the legacy
  // leads table is recreated by renaming "opportunities" back.
  "opportunity_contact_roles",
  "account_relationships",
  "competitors",
  // Release B (022) table; recreated by 022 from Company/legacy opportunities.
  "accreditations",
  // Phase 4 prerequisite bundle (024).
  "notifications",
  // Phase 3b & Phase 4 tables (025, 026).
  "quotation_lines",
  "quotation_option_groups",
  "quotation_revisions",
  "quotations",
  "price_book_entries",
  "item_master",
];
const DROP_TABLES = [...LEGACY_TABLES, "leads", "email_logs", "email_templates"];
const LEGACY_COLUMNS: Record<string, string[]> = {
  companies: [
    "version",
    "deleted_at",
    "registered_name",
    "tin",
    "parent_company_id",
    "barangay",
    "city",
    "province",
  ],
  contacts: ["version", "deleted_at"],
  leads: [
    "version",
    "deleted_at",
    // Phase 2 opportunity columns rewound after opportunities -> leads.
    "legacy_amount",
    "owner_id",
    "next_step",
    "close_date",
    "products_of_interest",
    "team_members",
    "competitor_id",
    "outcome_reason",
    "outcome_notes",
    "outcome_price_gap",
    "outcome_recorded_at",
    "outcome_recorded_by_id",
    "bid_invitation_date",
    "bid_deadline",
    "pre_bid_conference_at",
    "site_visit_date",
    "bid_bond_required",
    "bid_bond_amount",
    "bid_submission_status",
    "manual_cogs",
    "manual_tax",
    "manual_discount",
  ],
  projects: ["version", "deleted_at", "opportunity_id", "quotation_id"],
  activities: [
    "opportunity_id",
    "lead_id",
    "category",
    "status",
    "assignee_id",
    "due_date",
    "end_date",
    "all_day",
    "completed_at",
    "recurrence_rule",
    "recurrence_until",
    "recurrence_interval",
    "series_id",
    // Release B (022) column.
    "accreditation_id",
  ],
  documents: ["accreditation_id"],
  status_definitions: ["semantic", "probability"],
};
const LEGACY_CONSTRAINTS: Record<string, string[]> = {
  users: ["users_branch_id_fkey"],
  email_templates: ["email_templates_branch_id_fkey"],
};
const LEGACY_INDEXES = [
  "companies_branch_id_deleted_at_idx",
  "contacts_branch_id_deleted_at_idx",
  "leads_branch_id_deleted_at_idx",
  "projects_branch_id_deleted_at_idx",
  "email_templates_branch_id_idx",
  "email_logs_branch_id_idx",
  "email_logs_from_user_id_idx",
  "email_logs_status_idx",
];
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function cfg() {
  const url = new URL(process.env.DATABASE_URL!);
  const sslmode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  return {
    connectionString: url.toString(),
    ssl: sslmode === "disable" ? false : { rejectUnauthorized: false },
  };
}

async function createLegacyEmailTables(client: pg.Client) {
  // The final schema dropped the email subsystem; recreate the pre-014 shape
  // so migration 019 (FK/index repair) and 022 (email subsystem removal) are
  // rehearsed for real.
  await client.query(`
    DO $$
    BEGIN
      CREATE TYPE "EmailStatus" AS ENUM ('SENT', 'FAILED', 'PENDING');
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS "email_templates" (
      "id" TEXT NOT NULL,
      "branch_id" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "subject" TEXT NOT NULL,
      "body" TEXT NOT NULL,
      "category" TEXT,
      "is_active" BOOLEAN NOT NULL DEFAULT true,
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "email_templates_pkey" PRIMARY KEY ("id")
    )
  `);
  await client.query(
    `CREATE UNIQUE INDEX IF NOT EXISTS "email_templates_branch_id_name_key" ON "email_templates"("branch_id", "name")`
  );
  await client.query(`
    CREATE TABLE IF NOT EXISTS "email_logs" (
      "id" TEXT NOT NULL,
      "branch_id" TEXT NOT NULL,
      "template_id" TEXT,
      "from_user_id" TEXT NOT NULL,
      "to_email" TEXT NOT NULL,
      "to_name" TEXT,
      "subject" TEXT NOT NULL,
      "status" "EmailStatus" NOT NULL DEFAULT 'PENDING',
      "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "deleted_at" TIMESTAMP(3),
      "error_code" TEXT,
      "metadata" JSONB,
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "email_logs_pkey" PRIMARY KEY ("id")
    )
  `);
}

async function restoreRemovedLegacySchema(client: pg.Client) {
  // Columns and enum value removed from prisma/schema.prisma by release B but
  // still present on the pre-022 production database.
  await client.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "signature_email" TEXT`);
  await client.query(`
    ALTER TABLE "companies"
      ADD COLUMN IF NOT EXISTS "accreditation_status" "AccreditationStatus" NOT NULL DEFAULT 'NOT_STARTED',
      ADD COLUMN IF NOT EXISTS "accreditation_submitted_at" TIMESTAMP(3),
      ADD COLUMN IF NOT EXISTS "accreditation_decision_at" TIMESTAMP(3),
      ADD COLUMN IF NOT EXISTS "outreach_status" TEXT,
      ADD COLUMN IF NOT EXISTS "last_emailed_at" TIMESTAMP(3),
      ADD COLUMN IF NOT EXISTS "last_replied_at" TIMESTAMP(3)
  `);
  await client.query(
    `CREATE INDEX IF NOT EXISTS "companies_branch_id_outreach_status_idx" ON "companies"("branch_id", "outreach_status")`
  );
  await client.query(`
    ALTER TABLE "contacts"
      ADD COLUMN IF NOT EXISTS "email_opt_out" BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS "email_opt_out_at" TIMESTAMP(3)
  `);
  // Must run outside a transaction block; each query is autocommitted.
  await client.query(`ALTER TYPE "LeadType" ADD VALUE IF NOT EXISTS 'ACCREDITATION'`);
}

async function main() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is required");

  const explicit = process.env.ALLOW_DESTRUCTIVE_LEGACY_REWIND === "1";
  const host = new URL(raw).hostname;

  if (!explicit && process.env.CI !== "true") {
    throw new Error(
      "Refusing to rewind a database outside CI. Set ALLOW_DESTRUCTIVE_LEGACY_REWIND=1 only for an ephemeral database."
    );
  }
  if (!explicit && !LOCAL_HOSTS.has(host)) {
    throw new Error(
      `Refusing to rewind non-local database host "${host}". Set ALLOW_DESTRUCTIVE_LEGACY_REWIND=1 only for an ephemeral database.`
    );
  }

  const client = new pg.Client(cfg());
  await client.connect();

  try {
    for (const table of DROP_TABLES) {
      await client.query(`DROP TABLE IF EXISTS "${table}" CASCADE`);
    }

    // Restore the pre-rename table name on the post-push final schema.
    const tableState = await client.query(
      `SELECT
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'opportunities') AS has_opportunities,
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'leads') AS has_leads`
    );
    if (tableState.rows[0]?.has_opportunities && !tableState.rows[0]?.has_leads) {
      await client.query(`ALTER TABLE "opportunities" RENAME TO "leads"`);
    }

    const docCols = await client.query(
      `SELECT
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'documents' AND column_name = 'opportunity_id') AS has_opportunity_id,
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'documents' AND column_name = 'lead_id') AS has_lead_id`
    );
    if (docCols.rows[0]?.has_opportunity_id && !docCols.rows[0]?.has_lead_id) {
      await client.query(`ALTER TABLE "documents" RENAME COLUMN "opportunity_id" TO "lead_id"`);
    }

    await createLegacyEmailTables(client);

    for (const [table, constraints] of Object.entries(LEGACY_CONSTRAINTS)) {
      for (const constraint of constraints) {
        await client.query(`ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${constraint}"`);
      }
    }

    for (const index of LEGACY_INDEXES) {
      await client.query(`DROP INDEX IF EXISTS "${index}"`);
    }

    for (const [table, columns] of Object.entries(LEGACY_COLUMNS)) {
      const drops = columns.map((column) => `DROP COLUMN IF EXISTS "${column}"`).join(", ");
      await client.query(`ALTER TABLE "${table}" ${drops}`);
    }

    await restoreRemovedLegacySchema(client);

    const tables = await client.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [LEGACY_TABLES]
    );
    if (tables.rowCount && tables.rowCount > 0) {
      throw new Error(`legacy rewind failed; tables still present: ${tables.rows.map((r) => r.table_name).join(", ")}`);
    }

    const leftoverColumns: string[] = [];
    for (const [table, columns] of Object.entries(LEGACY_COLUMNS)) {
      const res = await client.query(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = $1 AND column_name = ANY($2::text[])`,
        [table, columns]
      );
      for (const row of res.rows as { column_name: string }[]) {
        if (columns.includes(row.column_name)) leftoverColumns.push(`${table}.${row.column_name}`);
      }
    }
    if (leftoverColumns.length > 0) {
      throw new Error(`legacy rewind failed; columns still present: ${leftoverColumns.join(", ")}`);
    }

    const indexes = await client.query(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = 'public' AND indexname = ANY($1::text[])`,
      [LEGACY_INDEXES]
    );
    if (indexes.rowCount && indexes.rowCount > 0) {
      throw new Error(
        `legacy rewind failed; indexes still present: ${indexes.rows.map((r) => r.indexname).join(", ")}`
      );
    }

    const constraints = await client.query(
      `SELECT conname FROM pg_constraint WHERE conname = ANY($1::text[])`,
      [Object.values(LEGACY_CONSTRAINTS).flat()]
    );
    if (constraints.rowCount && constraints.rowCount > 0) {
      throw new Error(
        `legacy rewind failed; constraints still present: ${constraints.rows.map((r) => r.conname).join(", ")}`
      );
    }

    const restored = await client.query(
      `SELECT
         EXISTS (SELECT 1 FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
                 WHERE t.typname = 'LeadType' AND e.enumlabel = 'ACCREDITATION') AS has_accreditation_enum,
         EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'public' AND table_name = 'email_templates') AS has_email_templates,
         EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'public' AND table_name = 'email_logs') AS has_email_logs,
         EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'companies'
                   AND column_name = 'accreditation_status') AS has_company_accreditation`
    );
    const state = restored.rows[0] as Record<string, boolean>;
    if (!state?.has_accreditation_enum || !state.has_email_templates || !state.has_email_logs || !state.has_company_accreditation) {
      throw new Error(`legacy rewind failed; legacy pre-022 shape incomplete: ${JSON.stringify(state)}`);
    }

    console.log(
      `Legacy rewind OK: dropped ${DROP_TABLES.length} tables, ` +
        `${Object.values(LEGACY_COLUMNS).flat().length} column definitions, ` +
        `${Object.values(LEGACY_CONSTRAINTS).flat().length} constraints, ` +
        `${LEGACY_INDEXES.length} indexes; restored legacy email tables, ` +
        `LeadType.ACCREDITATION and pre-022 business columns`
    );
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("FAILED:", error);
  process.exit(1);
});
