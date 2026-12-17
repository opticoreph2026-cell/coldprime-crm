import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import pg from "pg";
import { LEAD_STATUS_SEED } from "../lib/status-seed";

/**
 * Phase 2 migration reconciliation (021_phase2_deal_spine.sql).
 *
 * Usage (both phases are strictly read-only against the database):
 *   npx tsx -r dotenv/config scripts/reconcile-phase2-migration.ts --capture [path]
 *   npx tsx -r dotenv/config scripts/reconcile-phase2-migration.ts --verify [path]
 *
 * --capture must run immediately before 021 is applied (pre-021 shape: the
 * legacy "leads" table still exists, "opportunities" and the new "leads" table
 * do not, documents.lead_id has not been renamed and status_definitions has no
 * semantic/probability columns). It writes a JSON baseline that contains real
 * ids/amounts; keep it gitignored and never commit it.
 *
 * --verify must run immediately after 021 is applied, before the new "leads"
 * table receives rows, and proves:
 *   - every legacy lead survives 1:1 as an opportunity (row count, exact id
 *     set hash, row content hash, per-branch counts, amount sums to the centavo)
 *   - "estimatedValue" is copied to legacy_amount on every row
 *   - document links move from lead_id to opportunity_id without changing pairs
 *   - all untouched table row counts (companies, contacts, audit logs, import
 *     batches, activities, projects, outbox, etc.) are unchanged
 *   - legacy status definitions move to type "opportunity" with semantic and
 *     probability populated by the migration mapping
 *   - the default inquiry statuses are seeded per branch with deterministic ids
 *     and configured semantics/probabilities
 */

const DEFAULT_BASELINE_PATH = "phase2-baseline.json";

const EXPECTED_SEMANTIC: Record<string, string> = {
  New: "open",
  Contacted: "open",
  "Documents Submitted": "open",
  "Under Review": "open",
  "Quotation Sent": "open",
  Negotiation: "open",
  "Technical Discussion": "open",
  "Proposal Sent": "open",
  Won: "won",
  Accredited: "won",
  Confirmed: "won",
  Lost: "lost",
  Rejected: "lost",
  Inactive: "lost",
  "On Hold": "on_hold",
  Nurture: "nurture",
};

const EXPECTED_PROBABILITY: Record<string, number> = {
  New: 10,
  Contacted: 20,
  "Documents Submitted": 40,
  "Under Review": 60,
  "Quotation Sent": 40,
  Negotiation: 70,
  "Technical Discussion": 40,
  "Proposal Sent": 60,
  Won: 100,
  Accredited: 100,
  Confirmed: 100,
  Lost: 0,
  Rejected: 0,
  Inactive: 0,
  "On Hold": 25,
  Nurture: 15,
};

// Logical columns captured/compared across the rename. Pre-021 production
// kept Prisma's legacy camelCase names for the two relation columns
// (companyId/contactId); CI's rewound schema has company_id/contact_id. Read
// whichever physical columns exist and normalize the selected names so the
// baseline hashes are identical before and after 021.
const LEGACY_LEAD_COLUMNS = [
  { column: "id", aliases: ["id"] },
  { column: "branch_id", aliases: ["branch_id"] },
  { column: "company_id", aliases: ["company_id", "companyId"] },
  { column: "contact_id", aliases: ["contact_id", "contactId"] },
  { column: "source", aliases: ["source"] },
  { column: "industry", aliases: ["industry"] },
  { column: "type", aliases: ["type"] },
  { column: "status", aliases: ["status"] },
  { column: "priority", aliases: ["priority"] },
  { column: "estimatedValue", aliases: ["estimatedValue"] },
  { column: "lastContactDate", aliases: ["lastContactDate"] },
  { column: "nextFollowUp", aliases: ["nextFollowUp"] },
  { column: "assignedTo", aliases: ["assignedTo"] },
  { column: "notes", aliases: ["notes"] },
  { column: "version", aliases: ["version"] },
  { column: "deleted_at", aliases: ["deleted_at"] },
  { column: "date_added", aliases: ["date_added"] },
  { column: "created_at", aliases: ["created_at"] },
  { column: "updated_at", aliases: ["updated_at"] },
] as const;

type LegacyLeadRow = {
  id: string;
  branch_id: string;
  estimatedValue: string | null;
  status: string;
  [key: string]: unknown;
};

type StatusBaselineRow = {
  id: string;
  branchId: string;
  name: string;
  type: string;
  sortOrder: number;
  isActive: boolean;
};

type StatusCurrentRow = StatusBaselineRow & {
  semantic: string | null;
  probability: number | null;
};

type Baseline = {
  version: 1;
  stage: "pre-021";
  capturedAt: string;
  branches: string[];
  legacy: {
    count: number;
    amountSum: string;
    idHash: string;
    rowHash: string;
    perBranch: Array<{ branchId: string; count: number; amountSum: string }>;
    statusCounts: Record<string, number>;
  };
  documents: {
    total: number;
    linkedCount: number;
    linkHash: string;
  };
  activities: number;
  counts: Record<string, number>;
  statusDefinitions: StatusBaselineRow[];
};

function cfg() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is required");
  const url = new URL(raw);
  const sslmode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  return {
    connectionString: url.toString(),
    ssl: sslmode === "disable" ? false : { rejectUnauthorized: false },
  };
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

const ZERO = BigInt(0);
const HUNDRED = BigInt(100);

function toCents(value: string | null): bigint {
  if (value === null || value === undefined || value === "") return ZERO;
  const negative = value.trim().startsWith("-");
  const [whole, frac = ""] = value.trim().replace(/^[+-]/, "").split(".");
  const cents = BigInt(whole || "0") * HUNDRED + BigInt((frac + "00").slice(0, 2));
  return negative ? -cents : cents;
}

function centsToString(cents: bigint): string {
  const negative = cents < ZERO;
  const abs = negative ? -cents : cents;
  const whole = abs / HUNDRED;
  const frac = (abs % HUNDRED).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${frac}`;
}

function idsHash(ids: string[]): string {
  return sha256([...ids].sort().join("\n"));
}

function rowsHash(rows: unknown[]): string {
  return sha256(rows.map((row) => JSON.stringify(row)).join("\n"));
}

function linkHash(rows: Array<{ id: string; link_id: string | null }>): string {
  return sha256(
    rows
      .filter((row) => row.link_id !== null)
      .map((row) => `${row.id}:${row.link_id}`)
      .sort()
      .join("\n")
  );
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

async function countRows(client: pg.Client, table: string): Promise<number> {
  if (!/^[A-Za-z0-9_]+$/.test(table)) throw new Error(`unsafe table name: ${table}`);
  const res = await client.query(`SELECT COUNT(*)::bigint AS count FROM "${table}"`);
  return Number(res.rows[0].count);
}

async function readLegacyLeads(
  client: pg.Client,
  table: "leads" | "opportunities"
): Promise<LegacyLeadRow[]> {
  const availableRes = await client.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1`,
    [table]
  );
  const available = new Set(
    (availableRes.rows as { column_name: string }[]).map((row) => row.column_name)
  );
  const columns = LEGACY_LEAD_COLUMNS.map(({ column, aliases }) => {
    const physical = aliases.find((alias) => available.has(alias));
    if (!physical) {
      throw new Error(
        `legacy table "${table}" is missing column "${column}" (looked for ${aliases.join(", ")})`
      );
    }
    return `"${physical}" AS "${column}"`;
  }).join(", ");
  const res = await client.query(`SELECT ${columns} FROM "${table}" ORDER BY "id" ASC`);
  return res.rows as LegacyLeadRow[];
}

function summarizeLegacy(rows: LegacyLeadRow[]) {
  const perBranch = new Map<string, { count: number; cents: bigint }>();
  const statusCounts: Record<string, number> = {};
  let totalCents = ZERO;
  for (const row of rows) {
    const branch = perBranch.get(row.branch_id) ?? { count: 0, cents: ZERO };
    branch.count += 1;
    branch.cents += toCents(row.estimatedValue);
    perBranch.set(row.branch_id, branch);
    totalCents += toCents(row.estimatedValue);
    statusCounts[row.status] = (statusCounts[row.status] ?? 0) + 1;
  }
  const sortedStatusCounts = Object.fromEntries(
    Object.entries(statusCounts).sort(([a], [b]) => a.localeCompare(b))
  );
  return {
    count: rows.length,
    amountSum: centsToString(totalCents),
    idHash: idsHash(rows.map((row) => row.id)),
    rowHash: rowsHash(rows),
    perBranch: [...perBranch.entries()]
      .map(([branchId, value]) => ({
        branchId,
        count: value.count,
        amountSum: centsToString(value.cents),
      }))
      .sort((a, b) => a.branchId.localeCompare(b.branchId)),
    statusCounts: sortedStatusCounts,
  };
}

async function readPublicTableCounts(client: pg.Client): Promise<Record<string, number>> {
  const res = await client.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
     ORDER BY table_name`
  );
  const excluded = new Set(["leads", "status_definitions"]);
  const counts: Record<string, number> = {};
  for (const row of res.rows as { table_name: string }[]) {
    const name = row.table_name;
    if (excluded.has(name) || name.startsWith("_prisma")) continue;
    counts[name] = await countRows(client, name);
  }
  return counts;
}

async function readDocumentLinks(
  client: pg.Client,
  column: "lead_id" | "opportunity_id"
): Promise<Array<{ id: string; link_id: string | null }>> {
  const res = await client.query(
    `SELECT "id", "${column}" AS link_id FROM "documents" ORDER BY "id" ASC`
  );
  return res.rows as Array<{ id: string; link_id: string | null }>;
}

async function capture(client: pg.Client, filePath: string): Promise<void> {
  if (!(await tableExists(client, "leads"))) {
    throw new Error("capture requires the legacy leads table (run before 021)");
  }
  if (await tableExists(client, "opportunities")) {
    throw new Error("capture requires pre-021 shape, but opportunities already exists");
  }
  if (await columnExists(client, "status_definitions", "semantic")) {
    throw new Error("capture requires pre-021 shape, but status_definitions.semantic already exists");
  }
  if (!(await columnExists(client, "documents", "lead_id"))) {
    throw new Error("capture requires pre-021 shape (documents.lead_id missing)");
  }

  const leads = await readLegacyLeads(client, "leads");
  const legacy = summarizeLegacy(leads);
  const documentLinks = await readDocumentLinks(client, "lead_id");
  const documents = {
    total: documentLinks.length,
    linkedCount: documentLinks.filter((row) => row.link_id !== null).length,
    linkHash: linkHash(documentLinks),
  };
  const activities = await countRows(client, "activities");
  const counts = await readPublicTableCounts(client);
  const branchesRes = await client.query(`SELECT "id" FROM "branches" ORDER BY "id" ASC`);
  const branches = (branchesRes.rows as { id: string }[]).map((row) => row.id);
  const statusesRes = await client.query(
    `SELECT "id", "branch_id" AS "branchId", "name", "type", "sortOrder", "isActive"
     FROM "status_definitions" ORDER BY "id" ASC`
  );
  const statusDefinitions = statusesRes.rows as StatusBaselineRow[];

  const baseline: Baseline = {
    version: 1,
    stage: "pre-021",
    capturedAt: new Date().toISOString(),
    branches,
    legacy,
    documents,
    activities,
    counts,
    statusDefinitions,
  };

  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, `${JSON.stringify(baseline, null, 2)}\n`, "utf8");

  console.log(
    `Phase 2 baseline captured: ${legacy.count} legacy lead(s), amount sum ${legacy.amountSum}, ` +
      `documents ${documents.total} (${documents.linkedCount} linked), ` +
      `status definitions ${statusDefinitions.length}, branches ${branches.length} -> ${resolved}`
  );
}

async function verify(client: pg.Client, filePath: string): Promise<void> {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`baseline file not found: ${resolved}`);
  }
  const baseline = JSON.parse(fs.readFileSync(resolved, "utf8")) as Baseline;
  if (baseline.version !== 1 || baseline.stage !== "pre-021") {
    throw new Error("baseline file has an unexpected version/stage");
  }

  const problems: string[] = [];
  const check = (condition: unknown, message: string) => {
    if (!condition) problems.push(message);
  };

  if (!(await tableExists(client, "opportunities"))) {
    throw new Error("verify requires post-021 shape (opportunities table missing)");
  }
  if (!(await tableExists(client, "leads"))) {
    throw new Error("verify requires post-021 shape (new leads table missing)");
  }
  if (!(await columnExists(client, "status_definitions", "semantic"))) {
    throw new Error("verify requires post-021 shape (status_definitions.semantic missing)");
  }
  if (!(await columnExists(client, "documents", "opportunity_id"))) {
    throw new Error("verify requires post-021 shape (documents.opportunity_id missing)");
  }

  // -----------------------------------------------------------------------
  // 1. Legacy leads -> opportunities
  // -----------------------------------------------------------------------
  const opportunities = await readLegacyLeads(client, "opportunities");
  const currentLegacy = summarizeLegacy(opportunities);
  check(
    currentLegacy.count === baseline.legacy.count,
    `legacy lead count mismatch: expected ${baseline.legacy.count}, got ${currentLegacy.count}`
  );
  check(
    currentLegacy.amountSum === baseline.legacy.amountSum,
    `legacy amount sum mismatch: expected ${baseline.legacy.amountSum}, got ${currentLegacy.amountSum}`
  );
  check(
    currentLegacy.idHash === baseline.legacy.idHash,
    "legacy id set hash mismatch (ids were not preserved 1:1)"
  );
  check(
    currentLegacy.rowHash === baseline.legacy.rowHash,
    "legacy row content hash mismatch (legacy columns changed during rename)"
  );
  check(
    JSON.stringify(currentLegacy.perBranch) === JSON.stringify(baseline.legacy.perBranch),
    `per-branch legacy reconciliation mismatch: expected ${JSON.stringify(
      baseline.legacy.perBranch
    )}, got ${JSON.stringify(currentLegacy.perBranch)}`
  );
  check(
    JSON.stringify(currentLegacy.statusCounts) === JSON.stringify(baseline.legacy.statusCounts),
    "legacy per-status counts mismatch"
  );

  const legacyAmountMismatch = await client.query(
    `SELECT COUNT(*)::int AS mismatches,
            COALESCE(SUM("legacy_amount"), 0)::text AS sum
     FROM "opportunities"
     WHERE "legacy_amount" IS DISTINCT FROM "estimatedValue"`
  );
  check(
    Number(legacyAmountMismatch.rows[0].mismatches) === 0,
    `legacy_amount differs from estimatedValue on ${legacyAmountMismatch.rows[0].mismatches} row(s)`
  );
  const legacyAmountSum = await client.query(
    `SELECT COALESCE(SUM("legacy_amount"), 0)::text AS sum FROM "opportunities"`
  );
  check(
    centsToString(toCents(legacyAmountSum.rows[0].sum)) === baseline.legacy.amountSum,
    `legacy_amount sum mismatch: expected ${baseline.legacy.amountSum}, got ${legacyAmountSum.rows[0].sum}`
  );

  // -----------------------------------------------------------------------
  // 2. Documents: lead_id -> opportunity_id
  // -----------------------------------------------------------------------
  const documentLinks = await readDocumentLinks(client, "opportunity_id");
  const linkedCount = documentLinks.filter((row) => row.link_id !== null).length;
  check(
    documentLinks.length === baseline.documents.total,
    `document count mismatch: expected ${baseline.documents.total}, got ${documentLinks.length}`
  );
  check(
    linkedCount === baseline.documents.linkedCount,
    `linked document count mismatch: expected ${baseline.documents.linkedCount}, got ${linkedCount}`
  );
  check(
    linkHash(documentLinks) === baseline.documents.linkHash,
    "document link pairs changed across lead_id -> opportunity_id rename"
  );

  // -----------------------------------------------------------------------
  // 3. Untouched table counts and migration defaults
  // -----------------------------------------------------------------------
  for (const [table, expected] of Object.entries(baseline.counts)) {
    if (!(await tableExists(client, table))) {
      problems.push(`table missing after migration: ${table}`);
      continue;
    }
    const actual = await countRows(client, table);
    check(actual === expected, `row count changed for ${table}: expected ${expected}, got ${actual}`);
  }
  const activities = await countRows(client, "activities");
  check(
    activities === baseline.activities,
    `activity count mismatch: expected ${baseline.activities}, got ${activities}`
  );
  const activityDefaults = await client.query(
    `SELECT COUNT(*)::int AS bad FROM "activities" WHERE "category" <> 'call' OR "status" <> 'Completed'`
  );
  check(
    Number(activityDefaults.rows[0].bad) === 0,
    `existing activities missing default category/status (${activityDefaults.rows[0].bad} row(s))`
  );

  // -----------------------------------------------------------------------
  // 4. New inquiry table is empty during the migration verification window
  // -----------------------------------------------------------------------
  const newLeadCount = await countRows(client, "leads");
  check(
    newLeadCount === 0,
    `new leads table has ${newLeadCount} row(s); verify must run immediately after migration, before app/seed writes`
  );
  for (const table of ["competitors", "account_relationships", "opportunity_contact_roles"]) {
    if (await tableExists(client, table)) {
      const count = await countRows(client, table);
      check(count === 0, `new table ${table} should be empty after migration, got ${count} row(s)`);
    } else {
      problems.push(`new table missing after migration: ${table}`);
    }
  }

  // -----------------------------------------------------------------------
  // 5. Status definitions: legacy pipeline -> opportunity semantics + seeded
  //    inquiry statuses
  // -----------------------------------------------------------------------
  const statusesRes = await client.query(
    `SELECT "id", "branch_id" AS "branchId", "name", "type", "sortOrder", "isActive", "semantic", "probability"
     FROM "status_definitions" ORDER BY "id" ASC`
  );
  const currentStatuses = statusesRes.rows as StatusCurrentRow[];
  const currentById = new Map(currentStatuses.map((row) => [row.id, row]));

  for (const legacyRow of baseline.statusDefinitions) {
    const current = currentById.get(legacyRow.id);
    if (!current) {
      problems.push(`status definition disappeared: ${legacyRow.id} (${legacyRow.name})`);
      continue;
    }
    const expectedType = legacyRow.type === "lead" ? "opportunity" : legacyRow.type;
    const expectedSemantic =
      expectedType === "opportunity" ? EXPECTED_SEMANTIC[legacyRow.name] ?? "open" : null;
    const expectedProbability =
      expectedType === "opportunity" ? EXPECTED_PROBABILITY[legacyRow.name] ?? 0 : null;
    check(
      current.branchId === legacyRow.branchId &&
        current.name === legacyRow.name &&
        current.sortOrder === legacyRow.sortOrder &&
        current.isActive === legacyRow.isActive,
      `status definition identity changed: ${legacyRow.id} (${legacyRow.name})`
    );
    check(
      current.type === expectedType,
      `status definition type mismatch for ${legacyRow.name}: expected ${expectedType}, got ${current.type}`
    );
    check(
      current.semantic === expectedSemantic,
      `status semantic mismatch for ${legacyRow.name} (${legacyRow.id}): expected ${expectedSemantic}, got ${current.semantic}`
    );
    check(
      current.probability === expectedProbability,
      `status probability mismatch for ${legacyRow.name} (${legacyRow.id}): expected ${expectedProbability}, got ${current.probability}`
    );
  }

  for (const branchId of baseline.branches) {
    for (const seed of LEAD_STATUS_SEED) {
      const id = `sd_${createHash("md5").update(`${branchId}:lead:${seed.name}`).digest("hex")}`;
      const current = currentById.get(id);
      if (!current) {
        problems.push(`seeded inquiry status missing for branch ${branchId}: ${seed.name} (${id})`);
        continue;
      }
      check(
        current.branchId === branchId &&
          current.name === seed.name &&
          current.type === "lead" &&
          current.semantic === seed.semantic &&
          current.probability === seed.probability &&
          current.sortOrder === seed.sortOrder &&
          current.isActive === true,
        `seeded inquiry status mismatch for branch ${branchId}: ${seed.name} (${id})`
      );
    }
  }

  const expectedStatusCount =
    baseline.statusDefinitions.length + baseline.branches.length * LEAD_STATUS_SEED.length;
  check(
    currentStatuses.length === expectedStatusCount,
    `status definition count mismatch: expected ${expectedStatusCount}, got ${currentStatuses.length}`
  );
  const inquiryStatusCount = currentStatuses.filter((row) => row.type === "lead").length;
  const expectedInquiryCount = baseline.branches.length * LEAD_STATUS_SEED.length;
  check(
    inquiryStatusCount === expectedInquiryCount,
    `lead (inquiry) status count mismatch: expected ${expectedInquiryCount}, got ${inquiryStatusCount}`
  );

  if (problems.length > 0) {
    console.error(`Phase 2 reconciliation FAILED (${problems.length} problem(s)):`);
    for (const problem of problems) console.error(` - ${problem}`);
    throw new Error("Phase 2 migration reconciliation failed");
  }

  console.log(
    `Phase 2 reconciliation OK: ${currentLegacy.count} legacy lead(s) preserved as opportunities, ` +
      `amount sum ${currentLegacy.amountSum} (legacy_amount matches estimatedValue on every row), ` +
      `documents ${documentLinks.length} (${linkedCount} linked), ` +
      `${Object.keys(baseline.counts).length} untouched table counts unchanged, ` +
      `status definitions ${currentStatuses.length} (${inquiryStatusCount} inquiry statuses across ${baseline.branches.length} branch(es))`
  );
}

async function main() {
  const args = process.argv.slice(2);
  const flags = args.filter((arg) => arg.startsWith("--"));
  const values = args.filter((arg) => !arg.startsWith("--"));
  if (flags.length !== 1 || !["--capture", "--verify"].includes(flags[0])) {
    throw new Error(
      "usage: reconcile-phase2-migration.ts --capture [baseline.json] | --verify [baseline.json]"
    );
  }
  if (values.length > 1) throw new Error("too many positional arguments");
  const baselinePath = values[0] || DEFAULT_BASELINE_PATH;

  const client = new pg.Client(cfg());
  await client.connect();
  try {
    if (flags[0] === "--capture") {
      await capture(client, baselinePath);
    } else {
      await verify(client, baselinePath);
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
