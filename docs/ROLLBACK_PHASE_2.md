# Rollback note — Phase 2 migration `021_phase2_deal_spine.sql`

Created: 2026-12-17
Applies to: `prisma/migrations/021_phase2_deal_spine.sql` (physical `Lead` → `Opportunity` rename + true `Lead` inquiry table + deal-spine tables/columns).
Related: `docs/PHASE_REPORTS/phase-2.md`, `docs/RUNBOOK_BACKUP.md`, `docs/DECISIONS.md` (C-14, C-18, C-19).

Production status (2026-12-17): `021` was applied forward to production (`--strict --transactional`, 52/52 statements) after verified backup #9 (`coldprime-backup-9`, run `50008658415`), with reconciliation verify, live schema audit (29 models / 57/57 FKs / 97/97 indexes / 0 drift) and smoke passing. Current production deployment is `dpl_DoScTrGN3vgswVn6m59X7xpVVm5r` (commit `67f36a6`, 2026-12-18). No rollback was performed; backup #9 is the authoritative pre-021 restore point if rollback is ever required.

## What the migration changes

- Renames the legacy `leads` table to `opportunities` (ids, audit rows, documents and import provenance are preserved).
- Renames `documents.lead_id` to `documents.opportunity_id` and renames the `leads_*` indexes.
- Creates the new `leads` (Inquiry), `competitors`, `account_relationships`, `opportunity_contact_roles` tables.
- Adds Phase 2 columns to `companies`, `opportunities` and `activities`; copies `"estimatedValue"` to `legacy_amount`; defaults existing activities to `category = 'call'`, `status = 'Completed'`.
- Moves legacy `status_definitions` rows of type `lead` to type `opportunity`, fills `semantic` / `probability` from the migration's name map, and seeds five inquiry statuses per branch (`New`, `Contacted`, `Qualified`, `Disqualified`, `Converted`) with deterministic ids `sd_<md5(branchId:lead:name)>`.
- `021` is additive and idempotent for re-application, but the rename is **not backward compatible** with the Phase 1a application build. Cut over in one window: fresh backup → apply `021` → reconciliation verify → schema audit → Vercel production deploy.

## Rollback triggers

Any of the following during rollout or immediately after deploy:

- `scripts/reconcile-phase2-migration.ts --verify` reports any row-count, id-hash, content-hash, amount, document-link or status-definition mismatch.
- `scripts/db-schema-audit.ts` reports drift against the Phase 2 schema.
- Vercel production deploy fails or serves errors after alias switch.
- Smoke checks show authentication, dashboard, Opportunities, Leads, Activities, Companies, Contacts or Emails regressing.
- Any suspected data loss or corruption.

## Preferred rollback: restore the verified pre-021 backup

The authoritative rollback is the fresh encrypted backup taken immediately before applying `021` (per C-19, `coldprime-backup-<N>` recorded in `docs/RUNBOOK_BACKUP.md` §8). Supabase PITR is not enabled (C-19).

1. **Freeze writes and announce maintenance.** Ask staff to stop entering data; disable the new deployment if it is live.
2. **Roll back the application first.** In Vercel, promote the previous Phase 1a production deployment `dpl_8GLQ38kb9VBAaGTobPAaAJ6SkBS9` back to `https://coldprime-crm.vercel.app` (or redeploy commit `0bccda4`). The Phase 1a build expects the pre-021 schema (`leads` as the opportunity model, `documents.lead_id`).
3. **Restore the pre-021 database backup.** Follow `docs/RUNBOOK_BACKUP.md` restore procedure (decrypt the pre-021 artifact, verify manifest/checksum, restore the `public` schema/data). Do not run the reverse SQL below against production unless backup restore is unavailable and Julius approves the data-loss trade-off.
4. **Verify the restored schema and data.**
   - Run `npx prisma validate` and `npx tsx -r dotenv/config scripts/db-schema-audit.ts` against the restored database using the Phase 1a code/schema (expected pre-Phase 2 audit: **25 models, 40/40 FKs, 69/69 indexes, 0 drift**).
   - Confirm the pre-021 baseline captured by `scripts/reconcile-phase2-migration.ts --capture` matches restored counts/amounts (legacy `leads`, documents linked via `lead_id`, statuses of type `lead`, audit/import counts).
   - Smoke: `/login`, dashboard, `/opportunities`, `/leads`, `/companies`, `/contacts`, `/activities`, `/emails`; check audit/import counts and status dropdowns.
5. **Record the incident** in `docs/DECISIONS.md` change log and notify Julius with the backup id, restore time and smoke result. Any data entered between backup and freeze is recovered from the failed instance/export if possible; otherwise re-entered.

The backup restore loses writes made after the backup timestamp; schedule the rollout window in low activity and freeze writes between backup and deploy to minimize this.

## Emergency logical revert (only if backup restore is impossible)

Only use this with Julius's explicit approval and only after taking a fresh snapshot/export of the post-021 database. It is provided as a last resort because manual down-migrations carry more risk than restoring the verified backup.

Preconditions: no new-app writes accepted since cutover (`leads`, `competitors`, `account_relationships`, `opportunity_contact_roles` are empty or exported); the pre-021 baseline (`phase2-baseline.json`, gitignored) is available to compare counts/amounts and status definitions.

1. Roll back the Vercel deployment to `dpl_8GLQ38kb9VBAaGTobPAaAJ6SkBS9` and block writes.
2. Export/snapshot current tables (`opportunities`, `leads`, status definitions, audit logs) before any DDL.
3. In a single transaction on the database:
   - `DROP TABLE IF EXISTS "opportunity_contact_roles", "account_relationships", "competitors", "leads" CASCADE;`
   - Drop the seeded inquiry statuses (`type = 'lead'` rows inserted by `021`, identifiable by deterministic `sd_…` ids and the five default names), move the migrated legacy status rows back to `type = 'lead'` (verify against the baseline status list first), then drop `status_definitions.semantic` and `status_definitions.probability`.
   - Drop the Phase 2 columns added by `021` from `activities` (`opportunity_id`, `lead_id`, `category`, `status`, `assignee_id`, `due_date`, `end_date`, `all_day`, `completed_at`, `recurrence_rule`, `recurrence_until`, `recurrence_interval`, `series_id`) and `companies` (`registered_name`, `tin`, `parent_company_id`, `barangay`, `city`, `province`).
   - Drop the Phase 2 columns added by `021` from `opportunities` (`legacy_amount`, `owner_id`, `next_step`, `close_date`, `products_of_interest`, `team_members`, `competitor_id`, `outcome_reason`, `outcome_notes`, `outcome_price_gap`, `outcome_recorded_at`, `outcome_recorded_by_id`, `bid_invitation_date`, `bid_deadline`, `pre_bid_conference_at`, `site_visit_date`, `bid_bond_required`, `bid_bond_amount`, `bid_submission_status`), then rename the table back: `ALTER TABLE "opportunities" RENAME TO "leads";`
   - Rename `documents.opportunity_id` back to `lead_id`; optionally rename the `opportunities_*` indexes back to `leads_*` (`scripts/db-rewind-to-legacy.ts` documents the index/constraint names).
4. Commit, then run the Phase 1a schema audit (`25 models, 40/40 FKs, 69/69 indexes, 0 drift`) and compare counts/amounts against `phase2-baseline.json`.
5. Smoke the Phase 1a app and record the incident in `docs/DECISIONS.md`.

## Retrying the migration after a failed attempt

`021_phase2_deal_spine.sql` is strict-mode safe, rewind-safe and double-apply idempotent (CI applies `014`–`021` twice against the ephemeral Postgres 16 database). The migration runner supports `--transactional` in strict mode; production applied `021` with `--strict --transactional` (single transaction, rollback on failure) and CI does the same. If an individual statement fails during a non-transactional apply, stop, fix the cause, confirm the database is still in the expected partial state, then re-run the migration runner in strict mode. Re-capture the baseline only if the database was restored or changed before the retry; otherwise re-run `--verify` against the original pre-021 baseline after the retry succeeds.
