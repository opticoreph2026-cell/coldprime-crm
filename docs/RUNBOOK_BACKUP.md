# RUNBOOK — Backup and Restore

Status: **AUTOMATED AND LIVE (C-19) — encrypted 6-hourly logical dumps with automatic restore verification. Pipeline implemented, proven locally against production and in CI (`backup-smoke`, run #40), and running in production: GitHub Actions run #2 (2026-12-15, pre-019) produced `coldprime-backup-2` (22 tables, 718 rows) and the artifact restored cleanly with the passphrase; run #3 (2026-12-15, post-019) produced `coldprime-backup-3` (22 tables, 719 rows) and passed the automatic encrypted-artifact restore check; run #4 (2026-12-16) was the first `schedule`-triggered run and is green with `coldprime-backup-4` (22 tables, 719 rows). The passphrase is stored in the owner's password manager (escrowed 2026-12-15); the temporary local copy was deleted and the clipboard cleared. Run #9 (2026-12-17, pre-Phase 2 migration, `50008658415`) produced `coldprime-backup-9` (25 tables, 723 rows, 126,449 bytes) and passed automatic restore verification. Run #17 (2026-12-19, pre-Release A/B `022`/`023` migrations, `50450324122`) produced `coldprime-backup-17` (29 tables, 757 rows, 156,737-byte artifact) and passed automatic restore verification; it is the authoritative pre-022 restore point.**
Owner: Julius (backup secrets and passphrase) · Operator: OpenCode/ops on instruction.
Created: 2026-12-05 · Last updated: 2026-12-19
Phase: 0 exit-gate evidence. This runbook does not itself close the gate; §10 lists the remaining evidence.

## 1. Purpose and scope

This runbook covers the Coldprime CRM production Postgres database on Supabase:

- encrypted logical dumps every 6 hours, stored outside the production database;
- automatic restore verification of every dump before it is uploaded;
- the manual restore drill that proves recovery end to end;
- the records an operator must keep as Phase 0 evidence.

**PITR is not used.** Supabase Point-in-Time Recovery is a paid add-on the owner cannot fund; decision C-19 replaced it with scheduled encrypted logical dumps. The accepted trade-off: worst-case data loss is up to one dump interval (6 hours), not minutes. Minute-level recovery is unavailable until C-19 is reopened.

It does **not** cover Vercel configuration, Supabase Storage objects, or third-party secrets. Those are listed in §9 as separate recovery items.

## 2. Targets

| Item | Target | Notes |
|---|---|---|
| Recovery point objective (RPO) | ≤ 6 hours | Dump interval under C-19. |
| Recovery time objective (RTO) | ≤ 2 hours | From incident declaration to validated application traffic. |
| Dump retention | 30 days | Private GitHub Actions artifacts; one run every 6 hours. |
| Restore verification | Every run | The workflow restores each dump before upload and fails on any count mismatch. |
| Drill frequency | Before go-live, quarterly, and before every major migration | A drill is not a production restore. |

## 3. Backup design

### 3.1 PITR retired (C-19)

PITR is disabled because it is a paid Supabase add-on. C-19 records the owner's acceptance of a 6-hour RPO and the loss of minute-level recovery. Do not claim PITR protection in any report or incident review. If the plan changes, reopen C-19 before enabling PITR and update this runbook.

### 3.2 Automated encrypted dump

`.github/workflows/backup.yml` runs on a 6-hour cron (`0 */6 * * *` UTC) and on manual dispatch:

1. Installs PostgreSQL 17 client tools (the production server is 17.6).
2. Runs `pg_dump --format=custom --schema=public` against the production session pooler.
3. Restores the plaintext dump into a disposable `postgres:17` service.
4. Builds the manifest from the **restored** database, not from live production, so concurrent writes cannot create false mismatches.
5. Deletes the plaintext dump.
6. Encrypts the dump with AES-256-GCM (scrypt-derived key, `CPBK1` payload) using `BACKUP_PASSPHRASE`.
7. Writes the `.dump.enc`, `.sha256`, and `.manifest.json` files.
8. Decrypts the artifact and restores it a second time, comparing every table count with the manifest.
9. Uploads only the encrypted files as a private 30-day artifact.

The job fails closed: no encrypted artifact is uploaded unless both restores and the checksum check succeed. Unencrypted dumps never leave the runner and are removed on success and failure.

`.github/workflows/ci.yml` also runs a `backup-smoke` job against two disposable PostgreSQL 17 services on every push, so the pipeline is exercised in CI without production credentials.

GitHub schedules and dispatches workflows only from the repository default branch; the default branch is `main` (set 2026-12-15; it was `master`, 141 commits behind). A workflow file that exists only on another branch is not dispatched and its schedule does not run.

### 3.3 Files per run

- `coldprime-<UTC timestamp>.dump.enc` — encrypted custom-format dump;
- `coldprime-<UTC timestamp>.dump.enc.sha256` — SHA-256 of the encrypted file;
- `coldprime-<UTC timestamp>.manifest.json` — dump and restore timestamps, `pg_dump` and server versions, project ref, plaintext/encrypted sizes, checksum, table count, and row counts for every `public` table.

Only the `public` schema is dumped. Supabase platform schemas (`auth`, `storage`, `vault`, `extensions`) are not CRM data; excluding them also avoids the `supabase_vault` restore failure observed in the 2026-12-15 drill.

## 4. Preconditions and secrets

Repository secrets (Settings → Secrets and variables → Actions):

- `BACKUP_DATABASE_URL` — production connection string using the **session pooler on port 5432**, not the transaction pooler on 6543. The script rewrites 6543 to 5432 and warns.
- `BACKUP_PASSPHRASE` — at least 16 characters, generated randomly, stored in the password manager. Losing it makes every artifact unrecoverable.

No service-role key or storage bucket is required; artifacts live in GitHub Actions storage. `RESTORE_DATABASE_URL` is only needed for local runs and must point at a disposable database, never production. The scripts refuse a restore target equal to the backup source.

Scheduled workflows are disabled automatically after 60 days of repository inactivity. Re-enable the workflow if production activity pauses.

## 5. Operating procedure

### 5.1 Enable (owner)

```bash
gh secret set BACKUP_DATABASE_URL
gh secret set BACKUP_PASSPHRASE
```

Or add both in the repository settings. Never paste either value into the repo, an issue, a chat, or a log.

### 5.2 Trigger and check

```bash
gh workflow run backup.yml
gh run list --workflow=backup.yml --limit 3
```

A good run logs `BACKUP: transaction pooler ...` only if 6543 was used, then `BACKUP_OK file=... tables=22` and `VERIFY_OK file=... tables=22 rows=...`. Download the artifact from the run page to keep an offsite copy if needed.

### 5.3 Local run

PowerShell, with PostgreSQL 17 `pg_dump`/`pg_restore` on `PATH` or set explicitly:

```powershell
$env:BACKUP_DATABASE_URL = "<session-pooler-connection-string>"
$env:BACKUP_PASSPHRASE   = "<passphrase-from-password-manager>"
$env:RESTORE_DATABASE_URL = "postgresql://postgres@127.0.0.1:55432/coldprime_restore?sslmode=disable"
$env:BACKUP_OUTPUT_DIR   = "$env:TEMP\coldprime-backup"
$env:PG_DUMP_BIN         = "C:\path\to\pg17\bin\pg_dump.exe"
$env:PG_RESTORE_BIN      = "C:\path\to\pg17\bin\pg_restore.exe"

npm run backup:db
npm run backup:verify
```

### 5.4 Failure handling

If the dump, restore check, checksum, encryption, or upload fails:

1. Do not delete the previous artifact.
2. Raise an incident to the owner.
3. Re-run after fixing the cause.
4. Record the failure and recovery in §8.

## 6. Restore drill procedure

A drill restores into a **new disposable Supabase project or local database**, never over production.

### 6.1 Prepare the target

1. Create a disposable project/database named `coldprime-restore-drill-YYYYMMDD`.
2. Store its connection string only in the session environment as `RESTORE_DATABASE_URL`.
3. Confirm the target is empty or safe to overwrite.

### 6.2 Restore the encrypted artifact

The automated path decrypts, restores with `--clean --if-exists --no-owner --no-privileges`, and compares counts:

```bash
BACKUP_FILE=backup-out/coldprime-YYYY-MM-DDTHH-MM-SSZ.dump.enc \
RESTORE_DATABASE_URL="$RESTORE_DATABASE_URL" \
BACKUP_PASSPHRASE="$BACKUP_PASSPHRASE" \
npm run backup:verify
```

For a manual inspection restore, decrypt first, run `pg_restore` yourself, then delete the temporary plaintext file.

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

Add quote/invoice/billing tables when those phases exist. For financial tables, compare a documented control total (for example, issued quotes and the sum of stored centavo totals) against the manifest/source. Do not copy real figures into this repository; record only pass/fail and the date in §8.

Then:

1. Point a local application instance at the restored database (`DATABASE_URL`).
2. Sign in with a disposable test account and smoke-test login, `/api/companies`, `/companies`, and `/dashboard`.
3. Confirm the app does not write during the smoke test, or use a disposable test account and clean up.
4. Record the actual RTO from target creation to validated smoke test.

### 6.4 Clean up

1. Remove the disposable project/database after evidence is recorded.
2. Delete temporary decrypted files.
3. Revoke temporary credentials.
4. Record the cleanup in §8.

## 7. Production restore (incident only)

1. Declare an incident and name an incident commander.
2. Freeze writes if the application is still reachable.
3. Choose the newest artifact whose restore check passed. The data-loss window is the time since that dump, up to 6 hours.
4. Restore to a new Supabase project first; validate with §6.3 before switching traffic.
5. Update the production `DATABASE_URL` only through the approved secret store.
6. Run the migration check and application smoke test.
7. Re-enable writes and monitor errors.
8. Hold a post-incident review; record the timeline, data-loss window, and follow-up actions.

## 8. Evidence log

Complete one row per drill or real restore. Do not record credentials or real financial figures.

| Date (UTC) | Type | Backup / target time | Restore target | RPO observed | RTO observed | Row-count check | Financial tie-out | Operator | Result | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-15 | Logical dump (manual) | `coldprime-2026-12-14.dump`, dump point `2026-12-14T18:10:19Z`, sha256 `7e7bf2ad…1451c55ac` | Disposable local PostgreSQL 17.12 database (`127.0.0.1:55432`) | Dump point; no PITR | ~2 min target→smoke; `pg_restore` 2.7 s | **PASS** — 22 public tables; all key row counts match manifest | N/A (no financial tables yet) | OpenCode (on Julius's instruction) | **PASS** | `supabase_vault` extension and `vault` schema excluded (Supabase-only, no CRM data); restore exit 0; restored schema audit reproduced the same 6 known drifts; login + `/api/companies` + `/companies` + `/dashboard` smoke passed; cluster stopped and deleted |
| 2026-12-15 | Automated pipeline (local proof) | `coldprime-2026-12-15T04-59-13-376Z.dump.enc`, dump `04:59:13Z`–`05:00:00Z`, sha256 `19fe1464…b0c0ec` | Disposable local PostgreSQL 17.12 database (`127.0.0.1:55432`) | 6-hour design (C-19); no PITR | Dump + plaintext restore + manifest ~54 s; encrypted artifact verify <10 s | **PASS** — 22 public tables, 718 rows, all counts match manifest | N/A | OpenCode | **PASS** | `backup-db.ts` + `verify-backup.ts` via tsx; public schema only; plaintext deleted; cluster stopped and deleted; artifact deleted after the test |
| 2026-12-15 | PITR | — | — | — | — | — | — | — | **RETIRED (C-19)** | Paid add-on not enabled; replaced by 6-hourly encrypted logical dumps. Not a passed drill. |
| 2026-12-15 | Automated pipeline (production) | `coldprime-2026-12-15T05-41-09-235Z.dump.enc`, dump `05:41:09Z`–`05:41:27Z`, sha256 `20fc2632…b6b05e3` | GitHub Actions disposable PostgreSQL 17 and local disposable PostgreSQL 17.12 (`127.0.0.1:55432`) | 6-hour design (C-19); no PITR | Run 102 s; dump 18 s; encrypted-artifact restore check 2 s; local verify passed | **PASS** — 22 public tables, 718 rows, all counts match manifest | N/A | GitHub Actions and OpenCode | **PASS** | [Run #2](https://github.com/opticoreph2026-cell/coldprime-crm/actions/runs/49472800101); artifact `coldprime-backup-2` (119,961 bytes, expires 2027-01-14); checksum verified; local `verify-backup.ts` restored the artifact with the passphrase; plaintext deleted. Run #1 was a bootstrap dispatch before passphrase escrow; its unrecoverable artifact was deleted. |
| 2026-12-15 | Automated pipeline (production, post-019) | `coldprime-2026-12-15T16-52-23-483Z.dump.enc`, dump `16:52:23Z`–`16:52:38Z`, sha256 `1940fe93…4064d24` | GitHub Actions disposable PostgreSQL 17 (plaintext) and disposable PostgreSQL 17 service (encrypted-artifact re-restore) | 6-hour design (C-19); no PITR | Run 103 s; dump 15 s; restore verified `16:52:40Z`; encrypted-artifact restore check passed | **PASS** — 22 public tables, 719 rows, counts match manifest | N/A | GitHub Actions | **PASS** | [Run #3](https://github.com/opticoreph2026-cell/coldprime-crm/actions/runs/49594627873) (`workflow_dispatch` on `7fd1034`); artifact `coldprime-backup-3` (122,034 bytes, expires 2027-01-14T16:52:41Z); post-`019` schema; checksum verified and manifest metadata inspected locally; plaintext deleted; no passphrase needed outside GitHub for the automatic check. |
| 2026-12-16 | Automated pipeline (production, first `schedule` run) | `coldprime-2026-12-16T01-53-34-525Z.dump.enc`, dump started `01:53:34Z`, sha256 `a36757c1…5ab00cbc` | GitHub Actions disposable PostgreSQL 17 (plaintext) and disposable PostgreSQL 17 service (encrypted-artifact re-restore) | 6-hour design (C-19); no PITR; scheduled run created `01:52:11Z` (GitHub delayed it from the `00:00Z` cron slot) | Run 110 s; dump + plaintext restore 23 s; encrypted-artifact verify `01:53:57Z`; upload `01:53:58Z` | **PASS** — 22 public tables, 719 rows, counts match manifest | N/A | GitHub Actions | **PASS** | [Run #4](https://github.com/opticoreph2026-cell/coldprime-crm/actions/runs/49696499839) (`schedule` on `2fe22d1`, the first cron-triggered run; the `2026-12-15 18:00Z` slot produced no run); artifact `coldprime-backup-4` (122,034 bytes, created `2026-12-16T01:53:58Z`, expires `2027-01-15T01:53:57Z`); log `BACKUP_OK bytes=120103 tables=22` and `VERIFY_OK tables=22 rows=719`; plaintext deleted; no passphrase needed outside GitHub for the automatic check. |
| 2026-12-17 | Automated pipeline (production, pre-`020` migration backup) | `coldprime-2026-12-17T04-32-51-917Z.dump.enc`, dump started `04:32:51Z`, sha256 `55617525089ae53a110ce1fb29c7bf2105c22c07af8a5cf464d5c75064d793be` | GitHub Actions disposable PostgreSQL 17 (plaintext) and disposable PostgreSQL 17 service (encrypted-artifact re-restore) | 6-hour design (C-19); no PITR | Run 104 s; dump + plaintext restore 24 s; encrypted-artifact verify `04:33:16Z`; upload `04:33:17Z` | **PASS** — 22 public tables, 720 rows, counts match manifest | N/A | GitHub Actions | **PASS** | [Run `49976353309`](https://github.com/opticoreph2026-cell/coldprime-crm/actions/runs/49976353309) (`workflow_dispatch` on `9383a77`, main, immediately before applying `020_permission_sets.sql` to production); artifact `coldprime-backup-7` (122,045 bytes, created `2026-12-17T04:33:17Z`, expires `2027-01-16T04:33:17Z`, digest `409732ff67a801a3d528ca28e6ba51c4266880295dbe2c0a8f9a2972790d22ad`); log `BACKUP_OK bytes=120114 tables=22` and `VERIFY_OK tables=22 rows=720`; plaintext deleted. |
| 2026-12-17 | Automated pipeline (production, pre-`021` Phase 2 migration backup) | `coldprime-2026-12-17T08-19-32-930Z.dump.enc`, sha256 `2b0f49a0c7f1b07b2745492a8ca1ddcb44991174755291a5f390734d381765bd` | GitHub Actions disposable PostgreSQL 17 (plaintext) and disposable PostgreSQL 17 service (encrypted-artifact re-restore) | 6-hour design (C-19); no PITR | Run green before migration (duration not recorded here) | **PASS** - 25 public tables, 723 rows | N/A | GitHub Actions | **PASS** | [Run `50008658415`](https://github.com/opticoreph2026-cell/coldprime-crm/actions/runs/50008658415) (`workflow_dispatch`, main, immediately before applying `021_phase2_deal_spine.sql` forward to production); artifact `coldprime-backup-9`; log `BACKUP_OK file=coldprime-2026-12-17T08-19-32-930Z.dump.enc bytes=126449 sha256=2b0f49a0c7f1b07b2745492a8ca1ddcb44991174755291a5f390734d381765bd tables=25` and `VERIFY_OK tables=25 rows=723`; used as the authoritative pre-021 restore point in `docs/ROLLBACK_PHASE_2.md`. |
| 2026-12-19 | Automated pipeline (production, pre-`022` Release A/B migration backup) | `coldprime-2026-12-19T05-44-16-476Z.dump.enc`, dump started `05:44:16Z`, sha256 `09a6fcfc96ed9d28d56839cfc1e6113c513634750451639fd856346e71e8df53` | GitHub Actions disposable PostgreSQL 17 (plaintext) and disposable PostgreSQL 17 service (encrypted-artifact re-restore) | 6-hour design (C-19); no PITR | Run 1m52s; backup dump/restore/upload `05:44:16Z`–`05:44:41Z`; encrypted-artifact verify passed | **PASS** — 29 public tables, 757 rows, counts match manifest | N/A | GitHub Actions | **PASS** | [Run `50450324122`](https://github.com/opticoreph2026-cell/coldprime-crm/actions/runs/50450324122) (`workflow_dispatch` on `bc9f903`, main, immediately before applying `022_salesforce_restructure.sql` + `023_reset_business_data.sql` to production); artifact `coldprime-backup-17` (ID `17293459804`, 156,737 bytes, created `2026-12-19T05:44:41Z`, expires `2027-01-18T05:44:40Z`, zip digest `sha256:a58d256e0f5fad91bd52b7fd25a42563e3b5d1e7cc4157c89de01389b064cd24`); log `BACKUP_OK file=coldprime-2026-12-19T05-44-16-476Z.dump.enc bytes=154596 sha256=09a6fcfc96ed9d28d56839cfc1e6113c513634750451639fd856346e71e8df53 tables=29` and `VERIFY_OK file=coldprime-2026-12-19T05-44-16-476Z.dump.enc tables=29 rows=757 sha256=09a6fcfc96ed9d28d56839cfc1e6113c513634750451639fd856346e71e8df53`; authoritative pre-022 restore point for Release A/B. |

## 9. Out of scope recovery items

These must be recoverable but are not stored in Postgres:

- Vercel project settings and environment variables;
- Supabase Storage objects (`documents`, `drawings`, `attachments`) and their bucket policies;
- DNS and domain configuration;
- third-party credentials (email, storage, any integration);
- the `AUTH_SECRET` and service-role keys.

Keep a sealed copy of the configuration inventory in the password manager. Rotating a leaked key is covered by the security checklist, not this runbook.

## 10. Phase 0 exit-gate evidence

The backup gate closes only when:

- [x] The PITR decision is recorded — C-19: not enabled; owner accepted a 6-hour RPO and the loss of minute-level recovery.
- [x] Encrypted automated dumps with automatic restore verification are implemented (`backup.yml`, `scripts/backup-db.ts`, `scripts/verify-backup.ts`, `lib/backup-crypto.ts` with tests) and proven locally against production data (§8).
- [x] The backup pipeline is exercised in CI on every push (`backup-smoke` job in `ci.yml`; green on CI run #40, `2a8b3ee`, 85 s).
- [x] The first GitHub Actions production run is green and its encrypted artifact is retained. Run #2 (2026-12-15) produced `coldprime-backup-2` (119,961 bytes, expires 2027-01-14); checksum verified and the artifact restored locally with the passphrase. Post-migration run #3 (2026-12-15, `49594627873`) produced `coldprime-backup-3` (122,034 bytes, expires 2027-01-14T16:52:41Z; 22 tables, 719 rows, SHA-256 `1940fe93…4064d24`) and passed the automatic encrypted-artifact restore check.
- [x] The backup passphrase is stored in the owner's password manager (confirmed 2026-12-15) and the temporary local copy is deleted (clipboard cleared as well). The passphrase is not recoverable from GitHub.
- [x] A logical-dump restore drill has been completed and recorded in §8. (Manual dump; 22 tables; key counts matched.)
- [x] The application smoke test passed against the restored database. (Login, `/api/companies`, `/companies`, `/dashboard`.)
- [x] Temporary projects, files, and credentials were cleaned up. (Local clusters stopped and deleted; no temporary Supabase projects were created.)

The backup pipeline is **live**, the passphrase is escrowed, and `019_repair_constraints.sql` is applied (live schema audit **0 drift**). Phase 0 closed on 2026-12-15; `docs/UI_AUDIT.md` and `docs/DATA_AUDIT.md` are signed off in the Phase 0 report.
