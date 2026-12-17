import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { splitSqlStatements } from "../lib/sql-statements";

// Usage: npx tsx -r dotenv/config scripts/db-run-migration.ts <sql-file-in-prisma/migrations> [--strict|--tolerant] [--transactional]
//
// Strict mode (default): stop at the first failed statement and exit non-zero.
// Tolerant mode (explicit --tolerant): run every statement, report failures,
// then exit non-zero. Tolerant mode is for diagnostics only; it is never a
// success path. There is no way to exit zero with a failed statement.
//
// --transactional (strict mode only): wrap all statements in one transaction
// and roll back on the first failure. Use for migrations whose statements are
// all transaction-safe (for example 021_phase2_deal_spine.sql).
function cfg() {
  const url = new URL(process.env.DATABASE_URL!);
  const sslmode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  return {
    connectionString: url.toString(),
    ssl: sslmode === "disable" ? false : { rejectUnauthorized: false },
  };
}

function preview(statement: string): string {
  return statement.replace(/\s+/g, " ").slice(0, 160);
}

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((arg) => !arg.startsWith("--"));
  const tolerant = args.includes("--tolerant");
  const explicitStrict = args.includes("--strict");
  const transactional = args.includes("--transactional");

  if (!file) throw new Error("usage: db-run-migration.ts <file.sql> [--strict|--tolerant] [--transactional]");
  if (tolerant && explicitStrict) throw new Error("choose either --strict or --tolerant, not both");
  if (tolerant && transactional) throw new Error("--transactional cannot be combined with --tolerant");

  const sql = fs.readFileSync(path.join(__dirname, "..", "prisma", "migrations", file), "utf8");
  const statements = splitSqlStatements(sql);
  if (statements.length === 0) throw new Error(`no statements found in ${file}`);

  const client = new pg.Client(cfg());
  await client.connect();

  let applied = 0;
  let failed = 0;
  let aborted = false;

  try {
    if (transactional) await client.query("BEGIN");
    for (const [index, statement] of statements.entries()) {
      try {
        await client.query(statement);
        applied++;
      } catch (error: unknown) {
        failed++;
        const message = error instanceof Error ? error.message : String(error);
        console.error(`FAILED statement ${index + 1}/${statements.length}: ${preview(statement)}`);
        console.error(`  ${message}`);
        if (!tolerant) {
          aborted = true;
          break;
        }
      }
    }
    if (transactional) {
      if (failed === 0) {
        await client.query("COMMIT");
      } else {
        await client.query("ROLLBACK");
        applied = 0;
      }
    }
  } catch (error) {
    if (transactional) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Connection already aborted; surface the original error below.
      }
      applied = 0;
    }
    throw error;
  } finally {
    await client.end();
  }

  const mode = tolerant ? "TOLERANT" : "STRICT";
  console.log(
    `${failed === 0 ? "OK" : "FAILED"} (${mode}): ${file} ` +
      `(${applied}/${statements.length} statements applied${failed > 0 ? `, ${failed} failed` : ""})`
  );

  if (failed > 0 || aborted) process.exit(1);
}

main().catch((error) => {
  console.error("FAILED:", error);
  process.exit(1);
});
