# PHASE REPORT — Phase 0: Stabilize

Release: R1 (Revenue spine) · Cut line: Phases 0–6
Status: **IN PROGRESS — exit gate NOT closed.** CI is green; the backup/restore runbook is written, but staging deploy, PITR enablement, the restore drill and the UI/data audit reviews remain open.
Created: 2026-11-24 · Updated: 2026-12-05

## Exit gate (per master §5)

- [x] CI green on `main` — run **#25** (`47493287873`), commit `66cd208`, conclusion **success**: `ci` success, `staging-check` success (secret absent → flagged), `staging-rehearsal` skipped as designed. Earlier green runs: #19 (`47473899408`, `0f11172`) and #18 (`47469813096`, `edfcbc8`).
- [x] `npm audit --omit=dev` meets the written gate: **0 critical, 0 high, 6 moderate** (`exceljs → archiver → archiver-utils/glob/rimraf/zip-stream`). The earlier "0 vulnerabilities" claim in this report was stale. `npm audit fix --force` would downgrade `exceljs` to 0.3.0, so it is not applied.
- [x] `npx tsc --noEmit` clean
- [x] `npm run lint` — 0 errors, 5 warnings (`lib/outbox.test.ts`)
- [x] `npm test` — current suite **103/103 passing** (11 files), including the Phase 3a pricing tests; Phase 0 baseline was 71/71.
- [x] Migration sequence check passes (15 sequential files)
- [ ] Staging deploys from CI — `.github/workflows/ci.yml` has `staging-check`, `staging-rehearsal` and `staging-deploy`. The rehearsal applies the newest raw-SQL patch with `scripts/db-run-migration.ts --strict` (the earlier `prisma migrate deploy` step was wrong: this repo has no Prisma migration ledger), and the deploy job calls the Vercel staging hook and checks `/login`. All three skip with a notice until the environment secrets exist. Run **#25** verified the skip path; the separate Supabase staging project and secrets are not created yet. Setup: `docs/STAGING_SETUP.md`.
- [ ] Backup + tested restore drill documented — `docs/RUNBOOK_BACKUP.md` now exists with the dump/PITR/drill procedure; PITR is not enabled and no drill evidence is recorded yet.
- [ ] `docs/UI_AUDIT.md` reviewed by Julius — exists; live screenshots/walkthrough pending.
- [ ] `docs/DATA_AUDIT.md` reviewed by Julius — exists; review not recorded.

## Slices delivered

| Slice | Content | Commit |
|---|---|---|
| 1 | Dependency & security pass: next 16.4.6, zod 4.6.7, prisma CLI → devDeps, TanStack Table 9, dnd-kit, cmdk, xlsx → exceljs, CI workflow | 11c6da7 |
| 2 | Decision register + architecture audit baseline (docs/DECISIONS.md, ARCHITECTURE_AUDIT.md committed) | b94baa4 |
| 3 | Hygiene: bulk-send flag-gated (BULK_SEND_ENABLED, default off), DOC-01 conflicts resolved, src/ deleted, middleware.ts → proxy.ts, shared Postgres rate limiter (RateLimit table, migration 014), RATE_LIMIT_STORE escape hatch | a5575f7, dbcc378, 904323b |
| 4 | Event outbox skeleton: EventOutbox model + migration 015, lib/outbox.ts (emitInTransaction, publishOutbox, ALLOWED_AUTOMATION_ACTIONS whitelist), unit tests | c3c7c25 |
| 5 | CI fix: remove invalid `prisma db push --skip-generate` step; migrations validated by sequence check + staging rehearsal | 25f69c8 |
| 6 | Sanitized CEC0622 workbook analysis; input register update; CI #19 green | 0f11172 |
| 7 | C-13 accepted; 75% labor confirmed; secret-gated staging migration rehearsal; CI #25 green | 66cd208 |

## Docs added

- `docs/DECISIONS.md` — input register (I-1..I-11), I-10 infrastructure decisions, accepted changes C-1..C-13, data profile, DOC-01 conflict resolutions, quotation-engine decisions §9, phase gate status §10
- `docs/reference/QUOTATION_WORKBOOK_ANALYSIS.md` — sanitized workbook map, pricing rules, linter mapping, arithmetic contract
- `docs/DATA_AUDIT.md` — production row counts + implications
- `docs/RUNBOOK_BACKUP.md` — PITR + nightly logical dump + restore drill procedure and evidence log (drill still pending)
- `docs/STAGING_SETUP.md` — step-by-step staging Supabase/Vercel/GitHub setup, production-shaped copy, first run and evidence
- `.github/workflows/ci.yml` — GitHub Actions CI (ubuntu + Postgres 16), plus the secret-gated staging rehearsal and deploy jobs

## Phase 1 status (2026-12-05)

**Phase 1a — NOT MET / DEFERRED (C-12).** Shell chrome is partial (AppShell, header, launcher, nav, command palette, quick create, notification bell; no persistent workspace tabs, no `?` help, navigation-only search; no dark mode/WCAG audit). No object registry for Account/Contact/Opportunity; no permission sets/capabilities/central access layer + path-by-path test matrix; no `DocumentSequence`; no soft delete/optimistic concurrency. Only the legacy `lib/cost.ts` role helper exists.

**Phase 1b — NOT MET / DEFERRED (C-12).** No full `ListView` (saved views, filters, column picker, inline edit, mass actions, kanban, server paging); no Path/highlights/related lists/activity composer/timeline/Feed/approvals; Setup is the legacy admin pages; no custom fields/indexing; no PH HVAC picklists; acceptance checklist and 50k-row benchmark not run.

The 16 Phase 1 shell slices are reskin work, not gate completion. Phase 2 has not started. Phase 3a is approved as a pure library only; Phase 4 remains blocked until Phase 1a passes.

## Blocked / awaiting Julius

- **Phase 0 close-out:** staging Supabase project + environment secrets (`STAGING_DATABASE_URL`, `STAGING_DEPLOY_HOOK_URL`, `STAGING_APP_URL`) per `docs/STAGING_SETUP.md`; PITR + `docs/RUNBOOK_BACKUP.md` + restore drill; review `docs/UI_AUDIT.md` and `docs/DATA_AUDIT.md`.
- **I-1:** 1–2 more quotations, including one revision, plus the issued client PDF → full Phase 3 completion.
- **I-2:** resolved 2026-12-05 (see `docs/DECISIONS.md` §9).
- **I-6:** structured vendor price lists → Phase 3b.
- **I-3:** PCAB/registration per branch and client PDF layout → Phase 5.
- **I-4:** discount threshold + PO approval matrix → Phases 5, 8.
- **I-11:** **RESOLVED 2026-12-05** — continue the document-control series at **CEC0758** (last issued CEC0757); last number configurable in Setup; one shared `CEC` series at launch. Allocation lands with `DocumentSequence` in Phase 1a/3b.

## Next

Phase 3a is built and CI green, C-13 is accepted, I-11 is resolved, and the CI staging rehearsal job exists (`66cd208`). The next work is **Phase 0 close-out**, not Phase 2 or Phase 3b:

1. Provision the staging Supabase project, seed it from a production-shaped dump, and add the three `staging` environment secrets; the CI rehearsal/deploy jobs are already in place and will run once the secrets exist. Follow `docs/STAGING_SETUP.md`.
2. Enable PITR; execute the restore drill in `docs/RUNBOOK_BACKUP.md`; record the evidence.
3. Julius reviews `docs/UI_AUDIT.md` and `docs/DATA_AUDIT.md`.

Do not deploy to production, start Phase 2, or start Phase 3b. Phase 0 stays unconfirmed until those gate items close.
