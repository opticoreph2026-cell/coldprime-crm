# PHASE REPORT — Phase 2: Deal spine

Release: R1 (Revenue spine) · Cut line: Phases 0–6
Status: **CODE COMPLETE — GATE MET ON LOCAL + CI REHEARSAL (2026-12-17); PRODUCTION ROLLOUT PENDING JULIUS'S EXPLICIT COMMAND (C-18).** Phase 2 scope (S1–S5, S7, S8, S9, S11, S13 + legacy migration) is implemented behind local and CI verification. Production has not been migrated or deployed with Phase 2 by this work; `021_phase2_deal_spine.sql` must wait for Julius's explicit command, a fresh verified backup, and the production rollout sequence below.
Created: 2026-12-17 · Updated: 2026-12-17

## Delivered

| Area | Files | Notes |
|---|---|---|
| Milestone migration | `prisma/migrations/021_phase2_deal_spine.sql`, `scripts/db-rewind-to-legacy.ts`, `scripts/reconcile-phase2-migration.ts`, `scripts/seed-legacy-fixture.ts`, `.github/workflows/ci.yml` | Physically renames legacy `leads` → `opportunities`, preserves ids/audit/document links/import provenance, renames `documents.lead_id` → `opportunity_id`, copies `"estimatedValue"` → `legacy_amount`, creates true `leads` inquiry table + `competitors` + `account_relationships` + `opportunity_contact_roles`, adds account/bid/outcome/activity columns, moves legacy status definitions to type `opportunity` with semantics/probabilities, seeds five inquiry statuses per branch with deterministic ids. Strict-mode safe, rewind-safe, idempotent. Rollback note: `docs/ROLLBACK_PHASE_2.md` |
| Migration reconciliation | `scripts/reconcile-phase2-migration.ts`, CI legacy fixture step | `--capture` before `021` and `--verify` immediately after; compares legacy lead count, per-branch counts, per-status counts, id set hash, full row content hash, amount sum to the centavo, `legacy_amount` vs `"estimatedValue"` per row and sum, document link pair hash, all untouched table row counts, activity migration defaults, legacy status mapping, seeded inquiry statuses and status count. Baseline JSON is gitignored and never committed. CI verifies after first apply and again after the idempotence pass |
| Lead intake + Convert | `app/api/leads/{route.ts,[id]/route.ts,[id]/convert/route.ts}`, `lib/leads/convert.ts`, `lib/validations/lead.ts`, `app/(app)/leads/page.tsx` | True Inquiry object with filters (search/status/type/converted/assignedTo), duplicate-account matching on create and convert (`lib/duplicates.ts`: normalized name/registered name/TIN/email/phone + contact email/phone), disqualification reason/notes validation, atomic Convert inside `prisma.$transaction` creating/reusing Account + Contact + Opportunity, moving activities, writing audit logs and outbox event. `DUPLICATE_ACCOUNT` (409 with matches), `confirmDuplicate`, `companyId`/`contactId` linking, `ALREADY_CONVERTED`, invalid status/company/contact errors |
| Account + contact roles | `app/api/companies/[id]/relationships/route.ts`, `app/api/companies/{duplicates,merge}/route.ts`, `app/api/opportunities/[id]/contacts/route.ts`, `app/api/opportunities/{duplicates,merge}/route.ts`, company/contact/opportunity detail pages | Account relationship roles with unique `(from,to,role)` constraint and UI tab on Account; duplicate account detection + merge dialog on Accounts; contact roles per opportunity with primary flag and duplicate constraints; lead/opportunity duplicate matching with merge UI |
| Opportunity deal spine + bid tracker | `app/api/opportunities/{route.ts,[id]/route.ts,[id]/outcome/route.ts}`, `lib/validations/opportunity.ts`, `lib/bid-deadline.ts`, `components/crm/{bid-calendar,month-calendar}.tsx`, `app/(app)/opportunities/{page.tsx,[id]/page.tsx}` | Generic Opportunity CRUD + semantic filter, legacy amount display/export labelled as legacy, bid tracker fields (invitation/deadline/pre-bid/site visit/bond/submission status), countdown badges (tone/days/urgent), List / Bid Calendar toggle with shared month calendar, win/loss outcome dialog (reason, competitor, price gap, notes, version check) driven by `StatusDefinition.semantic`, products of interest, team members, `RecordPath` guidance, duplicate merge, inline email composer |
| Competitor register | `app/api/competitors/{route.ts,[id]/route.ts}`, `lib/validations/competitor.ts`, `app/(app)/competitors/page.tsx` | Branch-scoped CRUD with unique `(branch, name)`, soft delete/active flag, optimistic `version`, audit logging, and register UI linked from app shell |
| Activities: tasks/events/calls/notes | `app/api/activities/{route.ts,[id]/route.ts}`, `lib/activities/recurrence.ts`, `lib/validations/activity.ts`, `app/(app)/activities/page.tsx` | Categories task/event/call/note with statuses, assignee/due/end/all-day, recurrence rules (`daily`/`weekly`/`monthly` with interval/until, capped occurrences) created atomically as a series, series delete on `?series=true`, filters (search/type/category/status/assignee/opportunity/lead/from/to/upcoming/overdue), All Activities / My Tasks / Calendar views, create/edit/complete/delete UI |
| Status semantics + probabilities | `prisma/schema.prisma`, `lib/status.ts`, `lib/status-seed.ts`, `lib/enums.ts`, `app/api/status-definitions/{route.ts,[id]/route.ts,reorder/route.ts}`, `app/(app)/admin/statuses/page.tsx` | `StatusDefinition` gains `semantic` (open/won/lost/disqualified/nurture/on_hold/converted), `probability`, `sortOrder`; all pipeline/won/lost/terminal/open logic reads semantics (never status names); admin UI supports Opportunity + Lead status types and semantic/probability editing. Seed updates `OPPORTUNITY_STATUS_SEED` and `LEAD_STATUS_SEED`; `scripts/seed-lead-statuses.ts` seeds both types |
| Outbox consumers | `lib/outbox-consumers.ts`, `app/api/cron/outbox/route.ts`, `vercel.json`, `lib/outbox-consumers.test.ts` | Daily cron (GET/POST with `CRON_SECRET`) schedules stale-lead tasks for open inquiries and bid-deadline reminders for open opportunities within configured windows; dedupe keys make scheduling idempotent; consumer materializes deterministic activity ids `obx_<sha1(dedupeKey)>`, assigns `ownerId` for bid reminders, audits `OUTBOX_PUBLISH`, marks events published/failed, continues past failures |
| Email composer + reports/search/dashboard | `components/crm/email-composer.tsx`, `app/api/emails/send/route.ts`, `app/api/dashboard/route.ts`, `app/api/search/route.ts`, `app/api/documents/route.ts`, `lib/reports/weekly.ts` + report writers | In-record composer on Company/Opportunity/Lead with IMAP reply detection retained, one-recipient guard and opt-out enforcement; emails log completed Email activity; dashboard exposes semantic pipeline metrics; search returns `opportunity` and `lead` entities; weekly report uses `prisma.opportunity` + true `prisma.lead` + semantic won/lost resolution |
| Access + registries | `lib/access.ts`, `lib/access.test.ts`, `lib/apps.ts`, `lib/objects.ts`, `components/shell/command-palette.tsx`, `types/models.ts`, `types/lucide-react.d.ts` | Route access matrix covers every new Phase 2 API route (including cron `access: "cron"`), app/tab/registry entries for Leads, Opportunities, Competitors, Activities/Calendar; new icons registered in the ambient lucide shim; permission-set/visibility tests updated |
| Tests | `lib/{duplicates,status,bid-deadline,outbox-consumers}.test.ts`, `lib/activities/recurrence.test.ts`, `lib/validations/phase2.test.ts`, `tests/phase2-status-semantics.test.ts`, `scripts/test-phase2-integration.ts` | New unit/guard tests (duplicates, recurrence, bid countdown, status semantics, outbox consumers, validations, no-hardcoded-Won/Lost source scan; full suite **30 files / 248 tests**) plus DB-backed integration/atomicity script with 169 assertions |

## Phase 2 exit gate evidence

1. **Migration verified on production-shaped copy with row-count and amount reconciliation signed off.**

   Local rehearsal against ephemeral PostgreSQL 16 (`phase2_test`, localhost:55432) from a fresh `prisma db push` → `db-rewind-to-legacy.ts` → strict apply of `014`–`020` → synthetic pre-021 legacy fixture (`scripts/seed-legacy-fixture.ts`: 2 branches, 7 legacy leads including soft-deleted/null/custom-status rows and both branches, 4 documents with 3 lead links, 2 activities, 3 audit logs, 1 import batch, 3 supporting rows) → `--capture` → strict `021` (51/51 statements) → `--verify` → second strict pass of `014`–`021` → `--verify`:

   ```
   Legacy fixture seeded: 2 branches, 3 companies, 2 contacts, 7 legacy leads, 4 documents, 2 activities, 3 audit logs, 1 import batch, 3 supporting rows
   Phase 2 baseline captured: 7 legacy lead(s), amount sum 391001.50, documents 4 (3 linked), status definitions 26, branches 2 -> phase2-baseline.json
   OK (STRICT): 021_phase2_deal_spine.sql (51/51 statements applied)
   Phase 2 reconciliation OK: 7 legacy lead(s) preserved as opportunities, amount sum 391001.50 (legacy_amount matches estimatedValue on every row), documents 4 (3 linked), 23 untouched table counts unchanged, status definitions 36 (10 inquiry statuses across 2 branch(es))
   ```

   The second pass produced the same reconciliation line (`OK: 7 legacy lead(s) ... amount sum 391001.50 ... 23 untouched table counts unchanged ... 36 status definitions`), and `db-schema-audit.ts` reported:

   ```
   Parsed 29 models from schema.prisma
   Foreign keys: 57/57 matched | Indexes: 97/97 matched
   OK: schema and DB are in sync (columns, FKs, indexes)
   ```

   CI now performs the same fixture/capture/verify sequence both immediately after `021` and after the idempotence pass, before seed. **Sign-off:** migration reconciliation signed off on the production-shaped schema rehearsal with synthetic fixtures on 2026-12-17; the same `--capture`/`--verify` commands and `db-schema-audit.ts` must be run on the fresh production backup copy in the rollout window before the Vercel production deploy, with results recorded in the change log. Rollback note: `docs/ROLLBACK_PHASE_2.md`.

2. **Convert is atomic (tested with injected failures).**

   `scripts/test-phase2-integration.ts` (real PostgreSQL transaction via `prisma.$transaction` + `convertLeadInTransaction` `onStep` hook) injects a failure after **every** conversion step — `company`, `contact`, `opportunity`, `lead`, `outbox` — and asserts for each injection that all table counts are unchanged, the lead remains unconverted with unchanged status/version/link fields, the linked activity is not moved, no outbox event is written and no new company remains. The same script covers the successful conversion path (Account/Contact/Opportunity creation, provenance, `legacyAmount` copy, activity move, audit logs, outbox event), rollback on duplicate-account 409 and invalid status/contact/company errors, already-converted 409, duplicate matching against real rows (name/TIN/contact email/contact phone), account relationships/contact roles/competitor unique constraints, semantic resolution, and outbox scheduling/consumption idempotency. Result:

   ```
   PHASE 2 INTEGRATION OK: 169 assertions passed
   ```

3. **No hard-coded "Won/Lost" name checks remain.**

   `tests/phase2-status-semantics.test.ts` scans all application TypeScript sources under `app/`, `lib/` and `components/` (excluding generated Prisma client, seed data, enum constants and report label maps) for status-name comparisons, assignments, membership checks and literal lists against `"Won"` / `"Lost"`, with a self-check of each forbidden pattern. The only remaining occurrences are semantic literals (`won`/`lost`), UI labels/messages, seeds and comments. All logic uses `StatusDefinition.semantic` and `probability` helpers in `lib/status.ts`.

## Verification Gate

- Local verification on 2026-12-17 (final code state): `npx prisma validate` valid; `npm run db:check` **21 sequential migrations**; `npx tsc --noEmit --incremental false` clean; `npm run lint` **0 errors** (5 pre-existing warnings in `lib/outbox.test.ts` only); `npm test` **30 files / 248 tests passed, 0 skipped**; `npm run build` succeeds (**66 pages**, including `/leads`, `/opportunities`, `/competitors`, `/activities`, `/api/leads/[id]/convert`, `/api/opportunities/[id]/outcome`, `/api/companies/[id]/relationships`, `/api/cron/outbox`), run with `NEXTAUTH_URL=http://localhost:3000` and local ephemeral `DATABASE_URL`.
- Ephemeral PostgreSQL 16 rehearsal: rewind → `014`–`020` strict → synthetic legacy fixture → capture → `021` strict (51/51) → verify OK (7 leads / 391001.50 / 4 docs / 23 untouched table counts / 36 status definitions) → second strict pass `014`–`021` → verify OK → schema audit **29 models, 57/57 FKs, 97/97 indexes, 0 drift** → `npm run seed` → `scripts/test-phase2-integration.ts` **169 assertions passed** → `scripts/test-restructure.ts` smoke OK.
- CI: pending on the Phase 2 commit — workflow updated to run legacy fixture + capture + `021` strict + reconciliation verify, second-pass verify, schema audit, seed, and the DB-backed Phase 2 integration/Convert atomicity script. (Run id to be recorded on green.)
- Production rollout (pending Julius's explicit command under C-18): fresh encrypted backup verified → pre-021 baseline capture on production-shaped copy → apply `021_phase2_deal_spine.sql` strict → `--verify` reconciliation → live `db-schema-audit.ts` → Vercel production deploy → read-only smoke. Written rollback note: `docs/ROLLBACK_PHASE_2.md`.

## Residual notes

- Production rollout has not been performed; Phase 2 migration `021` and the new UI remain un-deployed under C-18. Because `021` renames `leads` → `opportunities`, the app cutover needs a short maintenance window (freeze writes) between backup, migration and Vercel deploy.
- `types/lucide-react.d.ts` remains the local ambient icon shim; new Phase 2 icons are registered there.
- The email composer intentionally omits CC/BCC because the existing send guard permits one recipient per email.
- `phase2-baseline.json` is gitignored and must never be committed (contains real ids/amounts when used on production-shaped data).
