import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { decryptBackup } from "../lib/backup-crypto";

function resolveEncryptedFile(): string {
  const explicit = process.argv[2] || process.env.BACKUP_FILE;
  if (explicit) return path.resolve(explicit);

  const outputDir = path.resolve(process.env.BACKUP_OUTPUT_DIR || "backup-out");
  if (!fs.existsSync(outputDir)) throw new Error(`no backup directory at ${outputDir}`);
  const files = fs
    .readdirSync(outputDir)
    .filter((file) => file.endsWith(".dump.enc"))
    .sort()
    .map((file) => path.join(outputDir, file));
  if (files.length !== 1) {
    throw new Error(`expected exactly one .dump.enc in ${outputDir}, found ${files.length}; pass the file explicitly`);
  }
  return files[0];
}

function restoreTarget(): URL {
  const raw = process.env.RESTORE_DATABASE_URL;
  if (!raw) throw new Error("RESTORE_DATABASE_URL is required");
  const url = new URL(raw);
  const production = process.env.BACKUP_DATABASE_URL || process.env.DATABASE_URL;
  if (production && url.toString() === new URL(production).toString()) {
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

async function validateRestore(url: URL, manifest: { schemaTableCount: number; tables: Record<string, number> }) {
  const client = pgClient(url);
  await client.connect();
  try {
    const tablesResult = await client.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name`
    );
    const restoredNames = (tablesResult.rows as { table_name: string }[]).map((row) => row.table_name);
    const expectedNames = Object.keys(manifest.tables).sort();
    if (JSON.stringify(restoredNames) !== JSON.stringify(expectedNames)) {
      throw new Error(`table mismatch: restored=${restoredNames.join(",")} expected=${expectedNames.join(",")}`);
    }

    for (const table of expectedNames) {
      const identifier = `"${table.replace(/"/g, '""')}"`;
      const count = await client.query(`SELECT count(*)::int AS n FROM "public".${identifier}`);
      const actual = count.rows[0].n as number;
      const expected = manifest.tables[table];
      if (actual !== expected) {
        throw new Error(`row-count mismatch for ${table}: restored=${actual} expected=${expected}`);
      }
    }

    if (restoredNames.length !== manifest.schemaTableCount) {
      throw new Error(`table count mismatch: restored=${restoredNames.length} expected=${manifest.schemaTableCount}`);
    }

    return { tables: restoredNames.length, rows: Object.values(manifest.tables).reduce((sum, n) => sum + n, 0) };
  } finally {
    await client.end();
  }
}

async function main() {
  const encryptedPath = resolveEncryptedFile();
  if (!encryptedPath.endsWith(".dump.enc")) {
    throw new Error(`expected a .dump.enc file, got ${encryptedPath}`);
  }
  const base = encryptedPath.slice(0, -".dump.enc".length);
  const manifestPath = `${base}.manifest.json`;
  const checksumPath = `${encryptedPath}.sha256`;
  // Keep the decrypted dump outside the artifact directory and in a private
  // temp directory so a crashed job can never upload plaintext.
  const verifyDir = fs.mkdtempSync(path.join(os.tmpdir(), "coldprime-verify-"));
  const decryptedPath = path.join(verifyDir, `${path.basename(base)}.verify.dump`);
  const passphrase = process.env.BACKUP_PASSPHRASE;
  if (!passphrase) throw new Error("BACKUP_PASSPHRASE is required");

  if (!fs.existsSync(manifestPath)) throw new Error(`missing manifest: ${manifestPath}`);
  if (!fs.existsSync(checksumPath)) throw new Error(`missing checksum: ${checksumPath}`);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
    schemaTableCount: number;
    tables: Record<string, number>;
  };

  const encrypted = fs.readFileSync(encryptedPath);
  const actualSha = crypto.createHash("sha256").update(encrypted).digest("hex");
  const expectedSha = fs.readFileSync(checksumPath, "utf8").trim().split(/\s+/)[0];
  if (actualSha !== expectedSha) throw new Error(`checksum mismatch: actual=${actualSha} expected=${expectedSha}`);

  const url = restoreTarget();
  const pgRestore = process.env.PG_RESTORE_BIN || "pg_restore";
  const dbName = url.pathname.replace(/^\//, "") || "postgres";

  try {
    fs.writeFileSync(decryptedPath, decryptBackup(encrypted, passphrase));
    const restore = spawnSync(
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
        dbName,
        decryptedPath,
      ],
      {
        env: {
          ...process.env,
          PGPASSWORD: decodeURIComponent(url.password),
          PGSSLMODE: sslMode(url),
          PGCONNECT_TIMEOUT: process.env.PGCONNECT_TIMEOUT || "20",
        },
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      }
    );
    if (restore.error) {
      throw new Error(`${pgRestore} could not run: ${restore.error.message}`);
    }
    if (restore.status !== 0) {
      console.error(restore.stderr);
      throw new Error(`pg_restore failed with status ${restore.status}`);
    }
    if (restore.stderr.trim()) console.warn(restore.stderr.trim());

    const result = await validateRestore(url, manifest);
    console.log(
      `VERIFY_OK file=${path.basename(encryptedPath)} tables=${result.tables} rows=${result.rows} sha256=${actualSha}`
    );
  } finally {
    fs.rmSync(verifyDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
