import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { encryptBackup } from "../lib/backup-crypto";

function sourceUrl(): URL {
  const raw = process.env.BACKUP_DATABASE_URL || process.env.DATABASE_URL;
  if (!raw) {
    throw new Error("BACKUP_DATABASE_URL (or DATABASE_URL) is required");
  }

  const url = new URL(raw);
  // pg_dump must not use the transaction pooler (6543). The session pooler
  // listens on 5432 with the same credentials.
  if (url.port === "6543") {
    url.port = "5432";
    console.warn("BACKUP: transaction pooler port 6543 detected; using session pooler port 5432");
  }
  for (const key of ["pgbouncer", "connection_limit", "pool_timeout"]) {
    url.searchParams.delete(key);
  }
  return url;
}

function restoreUrl(source: URL): URL {
  const raw = process.env.RESTORE_DATABASE_URL;
  if (!raw) throw new Error("RESTORE_DATABASE_URL is required (disposable database, never production)");
  const url = new URL(raw);
  if (url.toString() === source.toString()) {
    throw new Error("RESTORE_DATABASE_URL must not point at the production database");
  }
  return url;
}

function sslMode(url: URL): string {
  return url.searchParams.get("sslmode") || (url.hostname === "localhost" || url.hostname === "127.0.0.1" ? "disable" : "require");
}

function pgClient(url: URL): pg.Client {
  const sslmode = url.searchParams.get("sslmode");
  const connection = new URL(url.toString());
  connection.searchParams.delete("sslmode");
  return new pg.Client({
    connectionString: connection.toString(),
    ssl: sslmode === "disable" ? false : { rejectUnauthorized: false },
  });
}

function tool(name: string, envVar: string): string {
  return process.env[envVar] || name;
}

function runTool(command: string, args: string[], url: URL): void {
  const result = spawnSync(command, args, {
    env: {
      ...process.env,
      PGPASSWORD: decodeURIComponent(url.password),
      PGSSLMODE: sslMode(url),
      PGCONNECT_TIMEOUT: process.env.PGCONNECT_TIMEOUT || "20",
    },
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) {
    throw new Error(`${command} could not run: ${result.error.message}`);
  }
  if (result.status !== 0) {
    if (result.stderr.trim()) console.error(result.stderr.trim());
    throw new Error(`${command} failed with status ${result.status}`);
  }
  if (result.stderr.trim()) console.warn(result.stderr.trim());
}

function dumpPlaintext(url: URL, file: string, pgDump: string): string {
  console.log(`BACKUP: dumping public schema from ${url.hostname} (${url.username})`);
  runTool(
    pgDump,
    [
      "--format=custom",
      "--schema=public",
      "--no-owner",
      "--no-privileges",
      "--lock-wait-timeout=30000",
      `--file=${file}`,
      "-h",
      url.hostname,
      "-p",
      url.port || "5432",
      "-U",
      decodeURIComponent(url.username),
      "-d",
      url.pathname.replace(/^\//, "") || "postgres",
    ],
    url
  );
  return file;
}

function restorePlaintext(dumpPath: string, url: URL, pgRestore: string): void {
  console.log(`BACKUP: restoring plaintext dump into ${url.hostname}:${url.port || "5432"} for verification`);
  runTool(
    pgRestore,
    [
      "--clean",
      "--if-exists",
      "--no-owner",
      "--no-privileges",
      "-h",
      url.hostname,
      "-p",
      url.port || "5432",
      "-U",
      decodeURIComponent(url.username),
      "-d",
      url.pathname.replace(/^\//, "") || "postgres",
      dumpPath,
    ],
    url
  );
}

async function productionMetadata(url: URL): Promise<{
  serverVersion: string;
  databaseSize: string;
  tableNames: string[];
}> {
  const client = pgClient(url);
  await client.connect();
  try {
    const version = await client.query("SHOW server_version");
    const size = await client.query("SELECT pg_size_pretty(pg_database_size(current_database())) AS size");
    const tables = await client.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name`
    );
    return {
      serverVersion: version.rows[0].server_version as string,
      databaseSize: size.rows[0].size as string,
      tableNames: (tables.rows as { table_name: string }[]).map((row) => row.table_name),
    };
  } finally {
    await client.end();
  }
}

async function restoredCounts(url: URL): Promise<{ tableNames: string[]; tables: Record<string, number> }> {
  const client = pgClient(url);
  await client.connect();
  try {
    const tablesResult = await client.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name`
    );
    const tableNames = (tablesResult.rows as { table_name: string }[]).map((row) => row.table_name);
    const tables: Record<string, number> = {};
    for (const table of tableNames) {
      const identifier = `"${table.replace(/"/g, '""')}"`;
      const count = await client.query(`SELECT count(*)::int AS n FROM "public".${identifier}`);
      tables[table] = count.rows[0].n as number;
    }
    return { tableNames, tables };
  } finally {
    await client.end();
  }
}

async function main() {
  const source = sourceUrl();
  const restore = restoreUrl(source);
  const outputDir = path.resolve(process.env.BACKUP_OUTPUT_DIR || "backup-out");
  fs.mkdirSync(outputDir, { recursive: true });

  const passphrase = process.env.BACKUP_PASSPHRASE;
  if (!passphrase) throw new Error("BACKUP_PASSPHRASE is required");
  if (passphrase.length < 16) throw new Error("BACKUP_PASSPHRASE must be at least 16 characters");

  const pgDump = tool("pg_dump", "PG_DUMP_BIN");
  const pgRestore = tool("pg_restore", "PG_RESTORE_BIN");
  const versionCheck = spawnSync(pgDump, ["--version"], { encoding: "utf8" });
  if (versionCheck.error || versionCheck.status !== 0) {
    throw new Error(`pg_dump is not available (${pgDump}). Set PG_DUMP_BIN or install PostgreSQL 17 client tools.`);
  }
  const pgDumpVersion = (versionCheck.stdout || "").trim();

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = path.join(outputDir, `coldprime-${stamp}`);
  const encryptedPath = `${base}.dump.enc`;
  const checksumPath = `${encryptedPath}.sha256`;
  const manifestPath = `${base}.manifest.json`;
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "coldprime-backup-"));
  const dumpPath = path.join(workDir, `coldprime-${stamp}.dump`);

  try {
    const startedAtUtc = new Date().toISOString();
    dumpPlaintext(source, dumpPath, pgDump);
    const dumpFinishedAtUtc = new Date().toISOString();

    // Counts come from restoring the dump itself, not from live production.
    // A concurrent write between dump and count would otherwise produce a
    // false mismatch on every verify run.
    restorePlaintext(dumpPath, restore, pgRestore);
    const restored = await restoredCounts(restore);
    const production = await productionMetadata(source);
    const restoredNames = restored.tableNames;
    const expectedNames = production.tableNames;
    if (JSON.stringify(restoredNames) !== JSON.stringify(expectedNames)) {
      throw new Error(`table set mismatch: restored=${restoredNames.join(",")} production=${expectedNames.join(",")}`);
    }
    const restoreVerifiedAtUtc = new Date().toISOString();

    const plaintext = fs.readFileSync(dumpPath);
    const encrypted = encryptBackup(plaintext, passphrase);
    fs.writeFileSync(encryptedPath, encrypted);
    const sha256 = crypto.createHash("sha256").update(encrypted).digest("hex");
    fs.writeFileSync(checksumPath, `${sha256}  ${path.basename(encryptedPath)}\n`, "ascii");

    const manifest = {
      format: "aes-256-gcm",
      dumpFormat: "custom",
      schema: "public",
      source: "production",
      projectRef: source.username.startsWith("postgres.") ? source.username.slice("postgres.".length) : null,
      dumpFile: path.basename(encryptedPath),
      startedAtUtc,
      dumpFinishedAtUtc,
      restoreVerifiedAtUtc,
      createdAtUtc: new Date().toISOString(),
      plaintextBytes: plaintext.length,
      encryptedBytes: encrypted.length,
      sha256,
      pgDumpVersion,
      serverVersion: production.serverVersion,
      databaseSize: production.databaseSize,
      schemaTableCount: restoredNames.length,
      tables: restored.tables,
      operator: process.env.GITHUB_ACTIONS === "true" ? "GitHub Actions" : "local operator",
    };
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    console.log(
      `BACKUP_OK file=${path.basename(encryptedPath)} bytes=${encrypted.length} sha256=${sha256} tables=${restoredNames.length}`
    );
    console.log(`BACKUP_DIR ${outputDir}`);
  } finally {
    // Never leave the unencrypted dump behind, including on failure.
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
