# Release Report — Email Removal and Salesforce-Style Restructure

- **Created:** 2026-12-19
- **Code commit:** `c63a165` (Release A/B implementation); production deployed from `bc9f903` (docs commit over the same code)
- **Status:** **PRODUCTION LIVE AND VERIFIED (2026-12-19).** Under Julius's explicit C-18 permission on 2026-12-19: fresh verified encrypted backup `coldprime-backup-17` (run `50450324122`) → `022_salesforce_restructure.sql` + `023_reset_business_data.sql` applied strictly/transactionally → schema audit **28 models, 57/57 FKs, 97/97 indexes, 0 drift** → production deployment `dpl_5G5ZAv9Zdmse9P2626HmESo4Eth1` (`bc9f903`) → smoke green. Business data reset is empty as approved; reference/config data preserved. Restore point: `coldprime-backup-17` (artifact `17293459804`, expires 2027-01-18).

## 1. Scope delivered

### Release A — Email subsystem removed

- Deleted Gmail/Resend integration, email templates, logs, mailbox, reply-check, bulk send, opt-out, composers, email crons, email-only libraries/scripts/tests and email dependencies (`nodemailer`, `imapflow`, `mailparser`, `resend`).
- Kept company/contact/vendor/user email address fields and the manual `"Email"` Activity type / email KPI activity.
- Added redirects: `/emails*` → `/dashboard`, `/email-templates*` → `/dashboard`.
- Kept outbox deal-spine infrastructure (`lib/outbox.ts`, `lib/outbox-consumers.ts`, `/api/cron/outbox`) and removed `email.send_single` from its automation whitelist (`lib/outbox.test.ts` asserts rejection).

### Release B — Salesforce-style restructure

- Opportunities list/detail at `/opportunities`; legacy `/bids*` redirects to `/opportunities*`. `PROJECT_BID` remains an Opportunity record type.
- Accreditation made first-class: `/accreditations`, `/accreditations/[id]`, CRUD APIs under `/api/accreditations`, links to Company, Activities and Documents; legacy `/accreditation*` redirects to `/accreditations*`.
- Added `/leads/[id]` and `/projects/[id]` detail pages; project API now includes documents.
- Company detail rewritten as an Account-style record page with highlights/details, accreditation summary, compact contacts/opportunities/projects with “View all” links, activity timeline, documents panel and relationships; removed redundant full Leads/Accreditation/Emails tabs.
- Saved-view `companyId` filter support across Contacts, Opportunities, Projects and Leads.
- Schema (`prisma/schema.prisma`): added `Accreditation`; removed `Company.accreditation*`/outreach fields, Contact opt-out fields, User `signatureEmail`, `ACCREDITATION` from `LeadType`, email models/enums; added `accreditationId` to `Activity`/`Document`; removed stale email capabilities.
- Seed (`prisma/seed.ts`): keeps only branches, users, permission sets/assignments, status definitions, document sequences (including current `CEC`), saved views and audit logs; no demo companies, contacts, leads, opportunities, vendors or products.
- Migration `022_salesforce_restructure.sql` applies the schema/enum/constraint restructure; migration `023_reset_business_data.sql` transactionally resets business data (companies, contacts, leads/opportunities, accreditations, projects, activities, competitors, relationships, contact roles, vendors/contacts/materials/products, documents, import batches, weekly report notes, event outbox, rate-limit rows). Historical `019_repair_constraints.sql` is untouched.

### Release C — Documentation and cleanup

- Updated `README.md` and `docs/STAGING_SETUP.md`; removed stale email route/cron references.
- CI migration rehearsal rewritten to exercise the final migration chain including legacy-shape rewind, `021` reconciliation, `022`/`023` first pass + idempotence pass, schema audit, seed, restructure smoke and Phase 2 integration.

## 2. Verification evidence

### 2.1 Local gates (2026-12-19, final code state on `c63a165` parent)

- `npx prisma validate` — valid.
- `npm run db:check` — 23 sequential migration files.
- `npx tsc --noEmit` — clean.
- `npm run lint` — 0 errors; 5 pre-existing `no-explicit-any` warnings in `lib/outbox.test.ts`.
- `npm test` — **29 test files / 228 tests passed, 0 skipped**.
- `npm run build` — succeeded with **58/58 static pages** including `/accreditations`, `/accreditations/[id]`, `/leads/[id]` and `/projects/[id]` (built against local test DB env override; no production env used).

### 2.2 Local PostgreSQL 16 migration rehearsal (`127.0.0.1:55432/restructure_test`)

Executed end-to-end against a fresh local PostgreSQL 16 database:

1. `scripts/db-rewind-to-legacy.ts` reconstructed pre-014 legacy shape, including legacy email tables, `LeadType.ACCREDITATION`, pre-022 Company/Contact/User columns, and dropped `accreditations`/`accreditation_id`.
2. Additive migrations `014`–`020` applied strictly (6/6 for `020`), then `scripts/seed-legacy-fixture.ts` seeded synthetic legacy data and baseline was captured (`phase2-baseline.json`, gitignored).
3. `021_phase2_deal_spine.sql --strict --transactional` applied **52/52 statements**; reconciliation verified (7 legacy leads preserved as opportunities, amount sum 391001.50, 4 documents, 23 untouched table counts unchanged, 36 status definitions with 10 inquiry statuses).
4. Second strict pass of `014`–`021` (including `021` 52/52) and reconciliation re-verified.
5. `022_salesforce_restructure.sql --strict --transactional` applied **22/22 statements**; `scripts/verify-restructure-migration.ts` **32 assertions passed**.
6. `023_reset_business_data.sql --strict --transactional` applied **19/19 statements**; second strict pass of `022` + `023` passed (idempotence).
7. `scripts/db-schema-audit.ts`: **28 models, 57/57 FKs, 97/97 indexes, 0 drift**.
8. `npm run seed` succeeded; `scripts/test-restructure.ts` — **SMOKE OK**.
9. `scripts/test-phase2-integration.ts` — **169 assertions passed**.

Local Next server smoke against the rehearsed DB also passed for `/dashboard`, all top-level pages and probe records (company, accreditation, lead, project) with cleanup; redirects verified 308: `/emails` → `/dashboard`, `/emails/compose` → `/dashboard`, `/email-templates` → `/dashboard`, `/bids` → `/opportunities`, `/accreditation` → `/accreditations`.

### 2.3 CI run `50449111052` on `c63a165` — GREEN

Both jobs succeeded (workflow https://github.com/opticoreph2026-cell/coldprime-crm/actions/runs/50449111052):

- **Typecheck, lint, tests, build** (2m43s): Prisma validate; migration sequence check; push schema to CI Postgres; rewind to pre-014 legacy shape; additive `014`–`020` strict; seed legacy fixture; baseline capture; `021` strict transactional; reconciliation verify; second pass `014`–`021` (including `021` 52/52) + re-verify; `022` strict transactional **22/22**; restructure verify **32 assertions passed**; `023` strict transactional **19/19**; second pass `022` + `023` idempotence; schema audit **28 models, 57/57 FKs, 97/97 indexes, 0 drift**; seed verify; restructure smoke **SMOKE OK**; Phase 2 integration **169 assertions passed**; typecheck; lint (0 errors, 5 pre-existing warnings); unit tests **29 files / 228 tests passed**; production build.
- **Backup and restore-verification smoke test** (1m21s): green.

### 2.4 Non-mutating Vercel Preview verification

- Preview deployment: `dpl_GULQaBLZ8PMGdi2XczhpTkZEcm6s` — `https://coldprime-kgkk7r6yp-opticoreph2026-9248s-projects.vercel.app` (target `preview`, state `READY`, created from `c63a165`).
- Verification was read-only GET/HEAD via `vercel curl` (automatic deployment-protection bypass); no forms submitted, no APIs mutated, no env vars changed, no production alias/deploy touched.
- `/login` → **200**, contains the tagline (with supplied branding) and contains no `/emails` or `/email-templates` links.
- `/manifest.webmanifest` → **200** `application/manifest+json`; `/brand/Coldprime%20Logo.png` → **200** `image/png` (1,400,732 bytes).
- Redirects (308): `/emails` → `/dashboard`; `/emails/compose` → `/dashboard`; `/email-templates` → `/dashboard`; `/bids` → `/opportunities`; `/bids/abc` → `/opportunities/abc`; `/accreditation` → `/accreditations`; `/accreditation/test` → `/accreditations/test`.
- Auth-protected paths without a session (`/`, `/dashboard`, `/accreditations`, `/opportunities`, `/contacts`, `/leads`, `/projects`) → **307** to `/login?callbackUrl=...` as expected.
- `/api/auth/csrf` on Preview → **500** `MissingSecret`. Vercel logs confirm `[auth][error] MissingSecret: Please define a secret`. The Preview environment has no Vercel env vars (`vercel env ls preview` returned none), so authenticated API/page smoke is not possible there. Preview is intentionally env-less/non-mutating and cannot point at production or run migrations. Production `/api/auth/csrf` remains **200**.

## 3. Production rollout — executed and verified (2026-12-19)

Julius gave explicit C-18 permission on 2026-12-19. No production action was taken before that permission.

### 3.1 Fresh verified encrypted backup (pre-022)

- Workflow run: GitHub Actions **Backup** run `50450324122` (`workflow_dispatch`, main `bc9f903`), green in 1m52s.
- Log: `BACKUP_OK file=coldprime-2026-12-19T05-44-16-476Z.dump.enc bytes=154596 sha256=09a6fcfc96ed9d28d56839cfc1e6113c513634750451639fd856346e71e8df53 tables=29`; `VERIFY_OK file=coldprime-2026-12-19T05-44-16-476Z.dump.enc tables=29 rows=757 sha256=09a6fcfc96ed9d28d56839cfc1e6113c513634750451639fd856346e71e8df53`.
- Artifact `coldprime-backup-17` (ID `17293459804`, 156,737 bytes, created `2026-12-19T05:44:41Z`, expires `2027-01-18T05:44:40Z`, zip digest `sha256:a58d256e0f5fad91bd52b7fd25a42563e3b5d1e7cc4157c89de01389b064cd24`). This is the authoritative pre-022 restore point.

### 3.2 Read-only production preflight (before 022)

Confirmed PostgreSQL 17.6 on the Supabase session pooler, **29 public tables**, pre-022 shape:

- `accreditations` absent; `email_templates` and `email_logs` present; `EmailStatus` enum and `LeadType.ACCREDITATION` present.
- Legacy columns present: `companies.accreditation_status/submitted_at/decision_at`, `companies.outreach_status/last_emailed_at/last_replied_at`, `contacts.email_opt_out/email_opt_out_at`, `users.signature_email`.
- Baseline rows: companies 129, contacts 15, leads 0, opportunities 1 (`PROJECT_BID`), activities 0, projects 0, documents 0, email_templates 18, email_logs 154, vendors 0, products 0, import_batches 0, EventOutbox 0, weekly_report_notes 1, RateLimit 18; preserved tables branches 2, users 3, status_definitions 160, document_sequences 1, audit_logs 255, permission_sets 0, saved_views 0.

### 3.3 Migration application and reconciliation

1. `022_salesforce_restructure.sql --strict --transactional` → `OK (STRICT): 022_salesforce_restructure.sql (22/22 statements applied)`.
2. Intermediate verification: `db-schema-audit.ts` → **28 models, 57/57 FKs, 97/97 indexes, 0 drift**; 28 public tables; `email_templates`/`email_logs`/`EmailStatus` removed; `accreditations` created; `LeadType` now `DESIGN_PARTNERSHIP, PROJECT_BID`; legacy columns remaining **0**; preserved counts unchanged (branches 2, users 3, status_definitions 160, document_sequences 1, audit_logs 255). Migrated accreditation rows: 0 (no production company had non-default legacy accreditation state; no legacy `ACCREDITATION` opportunities existed).
3. `023_reset_business_data.sql --strict --transactional`: first connect attempt failed before opening a transaction with a TLS socket reset (`ECONNRESET`); a read-only count check confirmed no rows changed (companies 129, contacts 15, opportunities 1, weekly_report_notes 1, RateLimit 18). Retry → `OK (STRICT): 023_reset_business_data.sql (19/19 statements applied)`.
4. Post-023 verification: `db-schema-audit.ts` → **28 models, 57/57 FKs, 97/97 indexes, 0 drift**; all approved delete-list tables zero (companies, contacts, leads, opportunities, accreditations, projects, activities, competitors, account_relationships, opportunity_contact_roles, vendors, vendor_contacts, vendor_materials, products, documents, import_batches, weekly_report_notes, EventOutbox, RateLimit); preserved counts unchanged: branches 2, users 3, status_definitions 160, document_sequences 1, audit_logs 255, permission_sets 0, permission_set_capabilities 0, saved_views 0; legacy columns remaining 0.

### 3.4 Production deployment

- Active production deployment: `dpl_5G5ZAv9Zdmse9P2626HmESo4Eth1` (`https://coldprime-dit19btsf-opticoreph2026-9248s-projects.vercel.app`), target `production`, state `READY`, commit **`bc9f903`** (`Record email removal and restructure release verification`), aliased to `https://coldprime-crm.vercel.app`.
- Timing note: the deployment became READY at `2026-12-19T05:45:23Z` during the rollout window (after backup completed) and before `022`/`023` finished. No production error logs were recorded for this deployment, and post-migration smoke passed.

### 3.5 Production smoke (read-only / non-mutating)

- `scripts/test-live-dashboard.ts`: login OK; dashboard fields all zero/empty as expected; `/dashboard`, `/admin/statuses`, `/vendors`, `/companies`, `/opportunities`, `/leads`, `/contacts`, `/projects`, `/accreditations`, `/activities`, `/users`, `/import-export` → **200**.
- `scripts/test-live-restructure.ts`: login OK; `/api/status-definitions?type=opportunity` → 200 (**16**), `?type=lead` → 200 (**5**); companies, accreditations (list + `UNDER_REVIEW` filter), opportunities (`PROJECT_BID`), leads, competitors, documents APIs → 200; `/accreditations`, `/companies`, `/leads`, `/opportunities` → 200.
- `scripts/test-live-sweep.ts`: all API GETs 200 (`/api/reports` 302 expected), no 5xx; all page GETs 200; `RESULT: sweep clean - no 5xx anywhere`.
- `scripts/test-live-layout.ts`: `RESULT: all 10 markup checks passed`.
- Redirects/assets: `/emails` & `/emails/compose` & `/email-templates` → 308 `/dashboard`; `/bids` → 308 `/opportunities`; `/bids/abc` → 308 `/opportunities/abc`; `/accreditation` → 308 `/accreditations`; `/accreditation/test` → 308 `/accreditations/test`; `/login`, `/manifest.webmanifest`, `/brand/Coldprime%20Logo.png`, `/api/auth/csrf` → 200; unauthenticated protected paths (`/`, `/dashboard`, `/accreditations`, `/opportunities`, `/leads`, `/projects`, `/companies`, `/contacts`) → 307 to `/login?callbackUrl=...`.
- Post-smoke data check: business/reset tables remain empty; preserved config/history counts unchanged; one `RateLimit` row was created by the login rate limiter during smoke.

**Data-reset warning:** `023_reset_business_data.sql` permanently deleted the approved pre-existing production business data (129 companies, 15 contacts, 1 opportunity, 18 email templates, 154 email log rows, 1 weekly report note and the other approved delete-list rows). Recovery requires restoring `coldprime-backup-17` per `docs/RUNBOOK_BACKUP.md`; no rollback was performed.
