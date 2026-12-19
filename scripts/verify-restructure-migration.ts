import "dotenv/config";
import { createHash } from "node:crypto";
import pg from "pg";

/**
 * Verifies the Release B restructure migration (022_salesforce_restructure.sql)
 * against the synthetic legacy fixture seeded by scripts/seed-legacy-fixture.ts
 * after 021 has been applied. Must run after 022 and before 023.
 */

const BRANCH_ALPHA = "branch_fixture_alpha";
const COMPANY_ALPHA = "co_fixture_alpha_1";
const LEAD_ALPHA_WON = "lead_fixture_alpha_won";
const LEAD_ALPHA_NEW = "lead_fixture_alpha_new";
const LEAD_ALPHA_LOST = "lead_fixture_alpha_lost";
const LEAD_ALPHA_DELETED = "lead_fixture_alpha_deleted";
const LEAD_ALPHA_NULL = "lead_fixture_alpha_null";
const LEAD_BETA_QUOTED = "lead_fixture_beta_quoted";
const LEAD_BETA_CUSTOM = "lead_fixture_beta_custom";
const DOC_ALPHA_CONTRACT = "doc_fixture_alpha_contract";
const DOC_ALPHA_QUOTE = "doc_fixture_alpha_quote";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

const ACC_COMPANY = `acc_co_${md5(COMPANY_ALPHA)}`;
const ACC_OPPORTUNITY = `acc_opp_${md5(LEAD_ALPHA_WON)}`;

let checks = 0;
function assert(condition: unknown, message: string): asserts condition {
  checks++;
  if (!condition) throw new Error(`ASSERT FAILED: ${message}`);
}

function md5(value: string): string {
  return createHash("md5").update(value).digest("hex");
}

function cfg() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is required");
  const url = new URL(raw);
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(
      `Refusing to verify restructure fixture against non-local host "${url.hostname}"`
    );
  }
  const sslmode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  return {
    connectionString: url.toString(),
    ssl: sslmode === "disable" ? false : { rejectUnauthorized: false },
  };
}

function timestampText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return String(value);
}

async function main() {
  const client = new pg.Client(cfg());
  await client.connect();
  try {
    const tables = await client.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name = ANY($1::text[])`,
      [["accreditations", "email_templates", "email_logs"]]
    );
    const present = new Set((tables.rows as { table_name: string }[]).map((r) => r.table_name));
    assert(present.has("accreditations"), "accreditations table exists");
    assert(!present.has("email_templates"), "email_templates table removed");
    assert(!present.has("email_logs"), "email_logs table removed");

    const emailType = await client.query(
      `SELECT 1 FROM pg_type WHERE typname = 'EmailStatus'`
    );
    assert(emailType.rowCount === 0, "EmailStatus enum removed");

    const legacyColumns = [
      ["companies", "accreditation_status"],
      ["companies", "accreditation_submitted_at"],
      ["companies", "accreditation_decision_at"],
      ["companies", "outreach_status"],
      ["companies", "last_emailed_at"],
      ["companies", "last_replied_at"],
      ["contacts", "email_opt_out"],
      ["contacts", "email_opt_out_at"],
      ["users", "signature_email"],
    ];
    const columns = await client.query(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [["companies", "contacts", "users"]]
    );
    const presentColumns = new Set(
      (columns.rows as { table_name: string; column_name: string }[]).map(
        (r) => `${r.table_name}.${r.column_name}`
      )
    );
    for (const [table, column] of legacyColumns) {
      assert(!presentColumns.has(`${table}.${column}`), `${table}.${column} removed`);
    }

    const labelsRes = await client.query(
      `SELECT array_agg(e.enumlabel::text ORDER BY e.enumlabel) AS labels
       FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
       WHERE t.typname = 'LeadType'`
    );
    const labels = ((labelsRes.rows[0]?.labels as string[] | null) ?? []).slice().sort();
    assert(
      JSON.stringify(labels) === JSON.stringify(["DESIGN_PARTNERSHIP", "PROJECT_BID"]),
      `LeadType labels are PROJECT_BID + DESIGN_PARTNERSHIP (got ${JSON.stringify(labels)})`
    );

    const accs = await client.query(
      `SELECT id, branch_id, company_id, status::text AS status,
              to_char(submitted_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS submitted_at,
              to_char(decision_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS decision_at,
              notes, version
       FROM accreditations WHERE id = ANY($1::text[]) ORDER BY id`,
      [[ACC_COMPANY, ACC_OPPORTUNITY]]
    );
    const accById = new Map(
      (accs.rows as Array<Record<string, unknown>>).map((row) => [String(row.id), row])
    );
    const fromCompany = accById.get(ACC_COMPANY);
    assert(Boolean(fromCompany), "legacy company accreditation migrated");
    assert(fromCompany?.branch_id === BRANCH_ALPHA, "company accreditation branch preserved");
    assert(fromCompany?.company_id === COMPANY_ALPHA, "company accreditation company preserved");
    assert(fromCompany?.status === "DOCUMENTS_SUBMITTED", "company accreditation status migrated");
    assert(
      timestampText(fromCompany?.submitted_at) === "2026-10-02T08:00:00.000",
      "company accreditation submittedAt migrated"
    );
    assert(fromCompany?.decision_at === null, "company accreditation decisionAt remains null");

    const fromOpportunity = accById.get(ACC_OPPORTUNITY);
    assert(Boolean(fromOpportunity), "legacy ACCREDITATION opportunity migrated");
    assert(fromOpportunity?.branch_id === BRANCH_ALPHA, "opportunity accreditation branch preserved");
    assert(fromOpportunity?.company_id === COMPANY_ALPHA, "opportunity accreditation company preserved");
    assert(fromOpportunity?.status === "ACCREDITED", "legacy Won accreditation maps to ACCREDITED");
    assert(
      timestampText(fromOpportunity?.submitted_at) === "2026-10-01T08:00:00.000",
      "opportunity accreditation submittedAt migrated from dateAdded"
    );
    assert(
      timestampText(fromOpportunity?.decision_at) === "2026-11-25T08:00:00.000",
      "opportunity accreditation decisionAt migrated from outcome/close/updated"
    );
    assert(
      fromOpportunity?.notes === "Synthetic awarded accreditation",
      "opportunity accreditation notes preserved"
    );
    assert(Number(fromOpportunity?.version) === 1, "opportunity accreditation starts at version 1");

    const expectedOpportunityIds = [
      LEAD_ALPHA_NEW,
      LEAD_ALPHA_LOST,
      LEAD_ALPHA_DELETED,
      LEAD_ALPHA_NULL,
      LEAD_BETA_QUOTED,
      LEAD_BETA_CUSTOM,
    ];
    const remaining = await client.query(
      `SELECT id FROM opportunities WHERE id = ANY($1::text[]) ORDER BY id`,
      [expectedOpportunityIds]
    );
    assert(
      remaining.rowCount === expectedOpportunityIds.length,
      `non-accreditation opportunities retained (${remaining.rowCount}/${expectedOpportunityIds.length})`
    );
    const migratedOpportunity = await client.query(
      `SELECT 1 FROM opportunities WHERE id = $1`,
      [LEAD_ALPHA_WON]
    );
    assert(migratedOpportunity.rowCount === 0, "migrated ACCREDITATION opportunity removed");

    const docs = await client.query(
      `SELECT id, opportunity_id, accreditation_id FROM documents
       WHERE id = ANY($1::text[]) ORDER BY id`,
      [[DOC_ALPHA_CONTRACT, DOC_ALPHA_QUOTE]]
    );
    const docById = new Map(
      (docs.rows as Array<Record<string, unknown>>).map((row) => [String(row.id), row])
    );
    assert(
      docById.get(DOC_ALPHA_CONTRACT)?.accreditation_id === ACC_OPPORTUNITY &&
        docById.get(DOC_ALPHA_CONTRACT)?.opportunity_id === null,
      "document linked to legacy accreditation opportunity moved to Accreditation"
    );
    assert(
      docById.get(DOC_ALPHA_QUOTE)?.opportunity_id === LEAD_ALPHA_NEW &&
        docById.get(DOC_ALPHA_QUOTE)?.accreditation_id === null,
      "non-accreditation opportunity document link preserved"
    );

    console.log(
      `Restructure migration verification OK: ${checks} assertions passed ` +
        `(company→${ACC_COMPANY}, opportunity→${ACC_OPPORTUNITY})`
    );
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
