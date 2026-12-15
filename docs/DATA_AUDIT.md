# DATA AUDIT — Coldprime CRM (Phase 0)

Snapshot of the production database at commit `c3c7c25` (2026-11-26), read-only via Prisma.

Owner close-out sign-off: **2026-12-15** — Phase 0 close-out authorized by Julius; migration state and row counts refreshed below, including the application of `019_repair_constraints.sql`.

## Row counts

Snapshot at `c3c7c25` (2026-11-26). A refreshed read-only recount on 2026-12-15 is in the right-hand column.

| Table | Rows (2026-11-26) | Rows (2026-12-15) | Notes |
|---|---|---|---|
| users | 3 | 2 | 1 HEAD_ADMIN, 1 STAFF |
| branches | 2 | 2 | Cebu, Manila |
| companies | 129 | 129 | The only meaningful legacy dataset |
| contacts | 15 | 15 | |
| leads | 0 | 1 | The single row is **soft-deleted** (`deleted_at` set, `version` 2, `status` New). Zero active leads; C-1 Lead→Opportunity migration remains near-trivial but the table is no longer literally empty. |
| projects | 0 | 0 | Empty — Phase 9 has no legacy projects to migrate |
| activities | 0 | 0 | |
| products | 1 | 1 | Stub — Phase 3 item master has essentially nothing to migrate |
| vendors | 1 | 0 | Stub |
| vendor_materials | 1 | 0 | Stub |
| documents | 0 | 0 | |
| email_logs | 154 | 154 | Must survive any table/model rename |
| email_templates | 22 | 18 | |
| audit_logs | 230 | 240 | Must survive any migration |
| saved_views | — | 0 | Added by `018_saved_views.sql` |
| document_sequences | — | 1 | One row `quote:CEC`, `last_number` 757; next document number is **CEC0758** (I-11) |
| EventOutbox | — | 0 | Added by `015_event_outbox.sql` |
| RateLimit | — | 5 | Added by `014_rate_limit.sql` |
| leads with estimatedValue | 0 | 0 | The soft-deleted lead has `estimatedValue` 0.00 |
| leads linked to company | 0 | 0 | Soft-deleted lead has `companyId` null |

The 2026-12-15 recount also confirmed there are **0 orphan rows** on the four FK paths checked for `019_repair_constraints.sql` (`users.branch_id`, `email_templates.branch_id`, `email_logs.branch_id`, `email_logs.from_user_id`).

## Implications

1. **C-1 (Lead → Opportunity, Phase 2) is low-risk.** Zero active leads exist (one soft-deleted test row as of 2026-12-15), so there is no `legacy_amount` reconciliation unless data is entered before Phase 2. Recommend a temporary "no new deals in the CRM" guideline, or acceptance of re-entry — Julius's call. The existing soft-deleted row must still be handled by the expand-contract migration's backfill.
2. **Phase 3 item master has nothing to migrate** (1 product / 1 vendor / 1 material). The real work is the new price-list import (I-6).
3. **129 companies are the legacy dataset.** Phase 2 account-role work must map them (type/industry). Profile in detail before Phase 2.
4. **email_logs (154) + audit_logs (240) must survive migrations.** The Phase 2 Lead table rename does not touch these tables.
5. **No projects/activities/leads/documents** — the CRM is effectively a company directory + email system today. Phase 2 (deal spine) starts from a clean slate.

## Migration state (updated 2026-12-15)

Migrations `prisma/migrations/001–019.sql` (19 sequential files, verified by `npm run db:check`). The schema source of truth is `prisma/schema.prisma` (22 models).

Live production schema audit on 2026-12-15, **after applying `019_repair_constraints.sql`**: **22 models parsed, 37/37 foreign keys and 66/66 indexes matched — 0 drift**. Details:

- Applied `019_repair_constraints.sql` on 2026-12-15 with `scripts/db-run-migration.ts --strict` (**6/6 statements applied**); pre-check confirmed **0 orphan rows** on all four FK paths.
- Added and validated FKs `users(branch_id) → branches(id)` and `email_templates(branch_id) → branches(id)`.
- Added indexes on `email_templates(branch_id)`, `email_logs(branch_id)`, `email_logs(from_user_id)`, and `email_logs(status)`.
- `document_sequences_branch_id_fkey` from `016` remains present.
- The old unencrypted manual dump `coldprime-2026-12-14.dump` was deleted after the encrypted backup pipeline was proven and its passphrase escrowed; its `.sha256` and manifest metadata remain outside the repo at `C:\Users\Coldprime Sales\Documents\Coldprime-Backups\2026-12-15`.
