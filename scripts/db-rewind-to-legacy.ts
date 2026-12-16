import "dotenv/config";
import pg from "pg";

/**
 * CI-only: rewind an ephemeral Postgres database from the current Prisma
 * schema to the shape it had before migrations 014-018. The migration
 * rehearsal then applies those patches from a legacy state instead of after
 * `prisma db push` (where every additive patch is a no-op).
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
];
const LEGACY_COLUMNS: Record<string, string[]> = {
  companies: ["version", "deleted_at"],
  contacts: ["version", "deleted_at"],
  leads: ["version", "deleted_at"],
  projects: ["version", "deleted_at"],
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
    for (const table of LEGACY_TABLES) {
      await client.query(`DROP TABLE IF EXISTS "${table}" CASCADE`);
    }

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

    const tables = await client.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [LEGACY_TABLES]
    );
    if (tables.rowCount && tables.rowCount > 0) {
      throw new Error(`legacy rewind failed; tables still present: ${tables.rows.map((r) => r.table_name).join(", ")}`);
    }

    const columns = await client.query(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = ANY($1::text[])
         AND column_name = ANY($2::text[])`,
      [Object.keys(LEGACY_COLUMNS), Array.from(new Set(Object.values(LEGACY_COLUMNS).flat()))]
    );
    if (columns.rowCount && columns.rowCount > 0) {
      throw new Error(
        `legacy rewind failed; columns still present: ${columns.rows
          .map((r) => `${r.table_name}.${r.column_name}`)
          .join(", ")}`
      );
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

    console.log(
      `Legacy rewind OK: dropped ${LEGACY_TABLES.length} tables, ` +
        `${Object.values(LEGACY_COLUMNS).flat().length} column definitions, ` +
        `${Object.values(LEGACY_CONSTRAINTS).flat().length} constraints, ` +
        `${LEGACY_INDEXES.length} indexes`
    );
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("FAILED:", error);
  process.exit(1);
});
