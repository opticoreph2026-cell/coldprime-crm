# RUNBOOK — Backup and Restore

Status: **PARTIALLY EXERCISED (2026-12-15) — logical dump + disposable local restore drill PASS; PITR enablement and PITR drill pending.**
Owner: Julius (production Supabase plan, storage, credentials) · Operator: OpenCode/ops on instruction.
Created: 2026-12-05 · Last updated: 2026-12-15
Phase: 0 exit-gate evidence. This runbook does not itself close the gate; the drill evidence table must be completed.

## 1. Purpose and scope

This runbook covers the Coldprime CRM production Postgres database on Supabase:

- continuous protection through Supabase Point-in-Time Recovery (PITR);
- nightly logical dumps for independent retention and portability;
- the restore drill that proves both paths work;
- the records an operator must keep as Phase 0 evidence.

It does **not** cover Vercel configuration, Supabase Storage objects, or third-party secrets. Those are listed in §9 as separate recovery items.

## 2. Targets

| Item | Target | Notes |
|---|---|---|
| Recovery point objective (RPO) | ≤ 5 minutes | Requires PITR on a plan that supports it. |
| Recovery time objective (RTO) | ≤ 2 hours | From incident declaration to validated application traffic. |
| Nightly dump retention | 30 days | One dump per day; keep the latest 30. |
| Drill frequency | Before go-live, then quarterly | A drill is not a production restore. |

## 3. Backup layers

### 3.1 Supabase PITR

PITR is the primary recovery path for accidental writes and short-window corruption.

Owner action:

1. Confirm the production Supabase plan supports PITR.
2. Enable PITR and record the enabled date and retention window.
3. Store the Supabase organisation/project identifiers in the password manager, not in this repo.
4. Record the evidence in §8.

### 3.2 Nightly logical dump

The logical dump is the independent copy. It must be encrypted, checksummed, and stored outside the production database.

Suggested private storage: a dedicated private Supabase Storage bucket named `backups` (or an equivalent encrypted bucket). Never make the bucket public.

Each nightly run produces:

- `coldprime-YYYY-MM-DD.dump` — `pg_dump` custom format;
- `coldprime-YYYY-MM-DD.dump.sha256` — checksum;
- `coldprime-YYYY-MM-DD.manifest.json` — database name, dump start/end UTC, `pg_dump` version, schema table count, row counts for the key tables, operator/job id, checksum.

Retain 30 daily copies. Do not prune until the newest copy has passed its checksum and size check.

## 4. Preconditions

- PostgreSQL client tools version 16 or newer (`pg_dump`, `pg_restore`, `psql`) are installed on the operator machine or CI runner.
- `PRODUCTION_DATABASE_URL` is available only through the password manager or CI secret store. It is never written to the repo, a shell profile, or a log.
- Use the Supabase **direct** connection string (or session pooler) for `pg_dump`, not the transaction pooler. Long-running dumps are not reliable through a transaction pooler.
- `RESTORE_DATABASE_URL` points to a **disposable** database or project, never production.
- A private backup bucket exists and the operator has write access.
- The operator has the Supabase project role needed to view PITR and create a restore target.

## 5. Nightly logical dump procedure

Run from a trusted machine. The commands below are examples; use the tooling the owner has approved.

### 5.1 Create the dump

PowerShell:

```powershell
$stamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-dd")
$dump = "coldprime-$stamp.dump"
pg_dump $env:PRODUCTION_DATABASE_URL `
  --format=custom `
  --no-owner `
  --no-privileges `
  --file=$dump
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed" }
```

Bash:

```bash
stamp="$(date -u +%F)"
dump="coldprime-${stamp}.dump"
pg_dump "$PRODUCTION_DATABASE_URL" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="$dump"
```

Verify the archive is readable before uploading:

```bash
pg_restore --list "$dump" > /dev/null
```

### 5.2 Checksum and manifest

```powershell
Get-FileHash -Algorithm SHA256 $dump | ForEach-Object { "$($_.Hash)  $dump" } |
  Set-Content -Encoding ascii "$dump.sha256"
```

Bash:

```bash
sha256sum "$dump" > "$dump.sha256"
```

The manifest must include at least:

```json
{
  "database": "production",
  "startedAtUtc": "2026-12-05T18:00:00Z",
  "finishedAtUtc": "2026-12-05T18:04:12Z",
  "pgDumpVersion": "pg_dump (PostgreSQL) 16.x",
  "schemaTableCount": "from information_schema.tables",
  "rowCounts": {},
  "operator": "job-or-person",
  "sha256": "from the .sha256 file"
}
```

Populate `schemaTableCount` with `SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';` (this repo applies raw SQL patches and has no Prisma migration ledger) and row counts from the tables listed in §6.2.

### 5.3 Encrypt and upload

Encrypt the dump before upload if the storage layer is not already end-to-end encrypted for this use. Use the owner-approved tool (for example `age` or `gpg`), keep the private key in the password manager, and upload the encrypted file plus checksum and manifest to the private backup bucket.

Verify after upload:

- the object exists and is not public;
- the downloaded checksum matches;
- the manifest records the same checksum.

### 5.4 Failure handling

If the dump, checksum, manifest, encryption, or upload fails:

1. Do not delete the previous night's copy.
2. Raise an incident to the owner.
3. Re-run the job after fixing the cause.
4. Record the failure and recovery in §8.

## 6. Restore drill procedure

A drill restores into a **new disposable Supabase project or database**, never over production.

### 6.1 Prepare the target

1. Create a disposable project/database with a name such as `coldprime-restore-drill-YYYYMMDD`.
2. Store its connection string only in the session environment as `RESTORE_DATABASE_URL`.
3. Confirm the target is empty or safe to overwrite.

### 6.2 Restore the logical dump

```bash
pg_restore \
  --dbname="$RESTORE_DATABASE_URL" \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  coldprime-YYYY-MM-DD.dump
```

If the dump is encrypted, decrypt to a temporary file first, restore, then delete the temporary file.

### 6.3 Validate

Run read-only checks and compare with the manifest:

```sql
SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';
SELECT count(*) FROM "users";
SELECT count(*) FROM "companies";
SELECT count(*) FROM "leads";
SELECT count(*) FROM "products";
SELECT count(*) FROM "vendors";
```

Add quote/invoice/billing tables when those phases exist. For financial tables, compare a documented control total (for example, the count of issued quotes and the sum of stored centavo totals) against the manifest/source. Do not copy real figures into this repository; record only pass/fail and the date in §8.

Then:

1. Point a staging application instance at the restored database.
2. Sign in with a test account and smoke-test the main flows that exist at the time (login, list/record load, quotation read-only view).
3. Confirm the app does not write during the smoke test, or use a disposable test account and clean up.
4. Record the actual RTO from target creation to validated smoke test.

### 6.4 PITR drill

For the PITR path:

1. Note a target timestamp shortly after a known test write.
2. Use the Supabase dashboard to restore to a **new** project at that timestamp.
3. Run the same validation and smoke test.
4. Record the actual RPO (how far before the target timestamp the recovered data stops) and RTO.

Do not perform a PITR restore over the production project.

### 6.5 Clean up

1. Remove the disposable project/database after evidence is recorded, unless the owner wants it retained for inspection.
2. Delete temporary decrypted files.
3. Revoke any temporary credentials.
4. Record the cleanup in §8.

## 7. Production restore (incident only)

1. Declare an incident and name an incident commander.
2. Freeze writes if the application is still reachable.
3. Choose the recovery point: PITR for a recent window; logical dump for older or cross-project recovery.
4. Restore to a new Supabase project first; validate with §6.3 before switching traffic.
5. Update the production `DATABASE_URL` only through the approved secret store.
6. Run the migration check and application smoke test.
7. Re-enable writes and monitor errors.
8. Hold a post-incident review; record the timeline, data-loss window and follow-up actions.

## 8. Evidence log

Complete one row per drill or real restore. Do not record credentials or real financial figures.

| Date (UTC) | Type | Backup / target time | Restore target | RPO observed | RTO observed | Row-count check | Financial tie-out | Operator | Result | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-15 | Logical dump | `coldprime-2026-12-14.dump`, dump point `2026-12-14T18:10:19Z`, sha256 `7e7bf2ad…1451c55ac` | Disposable local PostgreSQL 17.12 database (`127.0.0.1:55432`) | Dump point; no PITR | ~2 min target→smoke; `pg_restore` 2.7 s | **PASS** — 22 public tables; all 18 key row counts match manifest | N/A (no financial tables yet) | OpenCode (on Julius's instruction) | **PASS** | `supabase_vault` extension and `vault` schema excluded (Supabase-only, no CRM data); restore exit 0; restored schema audit reproduced the same 6 known drifts; login + `/api/companies` + `/companies` + `/dashboard` smoke passed; cluster stopped and deleted |
| Pending | PITR | — | — | — | — | — | — | — | **NOT RUN** | PITR is not enabled; needs Supabase owner action |

## 9. Out of scope recovery items

These must be recoverable but are not stored in Postgres:

- Vercel project settings and environment variables;
- Supabase Storage objects (`documents`, `drawings`, `attachments`) and their bucket policies;
- DNS and domain configuration;
- third-party credentials (email, storage, any integration);
- the `AUTH_SECRET` and service-role keys.

Keep a sealed copy of the configuration inventory in the password manager. Rotating a leaked key is covered by the security checklist, not this runbook.

## 10. Phase 0 exit-gate evidence

The backup gate item closes only when:

- [ ] PITR is enabled and the enabled date/retention are recorded (owner action).
- [ ] At least one nightly logical dump has been produced, checksummed, encrypted and uploaded. **Partial 2026-12-15:** `coldprime-2026-12-14.dump` produced, `pg_restore --list` verified, SHA-256 + manifest written at `C:\Users\Coldprime Sales\Documents\Coldprime-Backups\2026-12-15`; encryption and upload to the private backup bucket are still pending.
- [x] A logical-dump restore drill has been completed and recorded in §8. (Disposable local PostgreSQL 17.12; 22 tables and all 18 key counts matched; `supabase_vault` excluded as Supabase-only.)
- [ ] A PITR restore drill has been completed and recorded in §8.
- [x] The application smoke test passed against the restored database. (Login, `/api/companies`, `/companies`, `/dashboard`.)
- [x] Temporary projects, files and credentials were cleaned up. (Local cluster stopped and deleted; no temporary Supabase projects were created.)

Until then, Phase 0 remains **unconfirmed**.
