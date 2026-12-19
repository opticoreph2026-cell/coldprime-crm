# Release Report — Email Removal and Salesforce-Style Restructure

- **Created:** 2026-12-19
- **Code commit:** `c63a165` (Release A/B implementation) plus this documentation commit
- **Status:** **CODE COMPLETE — LOCAL/CI/PREVIEW VERIFIED; PRODUCTION NOT APPLIED.** Migrations `022_salesforce_restructure.sql` and `023_reset_business_data.sql` are verified on local PostgreSQL 16 and CI PostgreSQL, but **have not been applied to production**. Production backup, migration, data reset and deployment remain blocked pending Julius's explicit C-18 command.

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

## 3. Production rollout — blocked pending C-18

No production DDL, backup, data deletion or deployment was performed in this release. Production remains at the pre-`022` schema and previous deployment.

Required sequence after Julius's explicit C-18 command:

1. Take a fresh encrypted production backup and verify restore (CI/backup pipeline).
2. Choose a low-activity window.
3. Apply `022_salesforce_restructure.sql` then `023_reset_business_data.sql` with `--strict --transactional`.
4. Run schema/row reconciliation and verification (schema audit, restructure verification on production).
5. Deploy the verified build immediately after migrations.
6. Run production smoke tests (login/dashboard/pages/APIs/redirects; expected data-reset empty state).

**Warning:** `023_reset_business_data.sql` intentionally deletes production business data per the approved reset list. Do not run it without the fresh verified backup and explicit C-18 approval.
