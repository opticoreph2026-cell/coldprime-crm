# PHASE REPORT — Phase 0: Stabilize

Release: R1 (Revenue spine) · Cut line: Phases 0–6
Status: **CLOSED / CONFIRMED (2026-12-15) — no external staging (C-14).** CI is green on `main`: run **#44** (`7fd1034`) passed both jobs including `backup-smoke`, and run **#43** (`080024c`) added the branch-scope regression tests for **153/153** passing tests. The earlier green runs #37 (`74f4c9b`) and #40 (`2a8b3ee`) covered legacy-shape rewind, strict double application of `014`–`019`, extended schema audit, seed, typecheck, lint, tests and build. A pre-migration logical dump (`coldprime-2026-12-14.dump`, 22 tables, SHA-256 + manifest) was restored into a disposable local PostgreSQL 17.12 database: all 18 key row counts matched and the app smoke test passed. PITR is **retired under C-19** (paid add-on); the backup gate is the 6-hourly encrypted logical-dump pipeline (`.github/workflows/backup.yml`) with automatic restore verification, proven locally against production (22 tables, 718 rows, checksum verified), exercised in CI by `backup-smoke`, and live in production. The backup passphrase escrow was completed on 2026-12-15 (stored in the owner's password manager; temporary local copy deleted and clipboard cleared). `019_repair_constraints.sql` was applied to production on 2026-12-15 (strict, 6/6 statements; live schema audit **37/37 FKs, 66/66 indexes, 0 drift**). `docs/UI_AUDIT.md` and `docs/DATA_AUDIT.md` are signed off; the old unencrypted manual dump was deleted. C-18 production app deployment still requires Julius's separate command. Operational follow-up: **closed** — the first schedule-triggered `backup.yml` run (#4, `49696499839`, `2026-12-16T01:52:11Z`) is green with artifact `coldprime-backup-4` (22 tables, 719 rows; see `docs/RUNBOOK_BACKUP.md` §8). There is no staging server or staging production.
Created: 2026-11-24 · Updated: 2026-12-16

## Exit gate (per master §5)

- [x] CI green on `main` — run **#44** (`7fd1034`, 2026-12-15) conclusion **success** with both jobs, including `backup-smoke`. Run **#43** (`080024c`) is green with the branch-scope regression tests and **153/153** unit tests. Earlier, run **#37** (`74f4c9b`) covered the dollar-quote-aware splitter, legacy-shape rewind (including the 6 drift constraints/indexes), strict double rehearsal of `014`–`019`, extended FK/index audit, seed, typecheck, lint, 143 tests and build; run **#40** (`2a8b3ee`) proved the backup pipeline in CI (`backup-smoke`, 85 s). Runs #30–#33 failed at `016`, #34 was the first green after the `016` fix, and #35 was cancelled at Build when a newer docs push superseded it.
- [x] `npm audit --omit=dev` meets the written gate: **0 critical, 0 high, 6 moderate** (`exceljs → archiver → archiver-utils/glob/rimraf/zip-stream`). The earlier "0 vulnerabilities" claim in this report was stale. `npm audit fix --force` would downgrade `exceljs` to 0.3.0, so it is not applied.
- [x] `npx tsc --noEmit` clean
- [x] `npm run lint` — 0 errors, 5 warnings (`lib/outbox.test.ts`)
- [x] `npm test` — current suite **153/153 passing** (20 files), including the Phase 3a pricing tests, 8 SQL-statement splitter tests, 4 backup-crypto round-trip/tamper tests, and 6 branch-scope regression tests; Phase 0 baseline was 71/71.
- [x] Migration sequence check passes (19 sequential files, `001`–`019`)
- [x] CI DB & migration rehearsal — `.github/workflows/ci.yml` runs `db:check`, `prisma db push`, rewinds the ephemeral database to its pre-014 shape, applies every patch from `014` onward strictly twice (correctness + idempotence), runs the extended `db-schema-audit.ts` (columns, FKs, indexes), and seeds. Green on run #37 for `014`–`019`, including the deliberately rewound `019` constraints/indexes. There are no staging jobs (C-14).
- [x] Backup + tested restore drill documented — **PASS for the drill, production run, and passphrase escrow (2026-12-15).** Manual pre-migration dump `coldprime-2026-12-14.dump` (427,316 bytes, 22 public tables, 630 TOC entries, SHA-256 `7e7bf2ad…1451c55ac`, manifest) at `C:\Users\Coldprime Sales\Documents\Coldprime-Backups\2026-12-15`; restored into a disposable local PostgreSQL 17.12 database: 22 public tables, all 18 key row counts matched, schema audit reproduced the same 6 known drifts, and login + `/api/companies` + `/companies` + `/dashboard` smoke passed. Under **C-19**, PITR is retired and the automated pipeline is implemented: `backup.yml` produces an encrypted dump every 6 hours, restores it before upload, and verifies the encrypted artifact again; `backup-smoke` runs the same pipeline in CI. Local proof against production: 22 tables, 718 rows, SHA-256 `19fe1464…b0c0ec`, plaintext deleted. Recorded in `docs/RUNBOOK_BACKUP.md` §8. Production run #2 (2026-12-15, `49472800101`) is green: `coldprime-backup-2` (119,961 bytes, expires 2027-01-14), 22 tables, 718 rows, checksum verified, and the artifact restored locally with the passphrase. Passphrase escrow completed 2026-12-15: stored in the owner's password manager; temporary local copy deleted and clipboard cleared. Post-migration production run #3 (2026-12-15, `49594627873`, `workflow_dispatch` on `7fd1034`) is green: `coldprime-backup-3` (122,034 bytes, expires 2027-01-14T16:52:41Z), 22 tables, 719 rows, SHA-256 `1940fe93…4064d24`, dump `16:52:23Z`–`16:52:38Z`, automatic restore verified `16:52:40Z`, automatic encrypted-artifact restore check passed, and no plaintext retained. First `schedule`-triggered run #4 (2026-12-16, `49696499839`, `2fe22d1`) is green: `coldprime-backup-4` (122,034 bytes, expires 2027-01-15T01:53:57Z), 22 tables, 719 rows, SHA-256 `a36757c1…5ab00cbc`, automatic restore and encrypted-artifact check passed.
- [x] `docs/UI_AUDIT.md` reviewed by Julius — **signed off 2026-12-15** as part of the owner-authorized Phase 0 close-out; no blocking spec conflicts in the Phase 0 gate. The unchecked live-visual walkthrough items remain a UI acceptance follow-up under Phase 1b.
- [x] `docs/DATA_AUDIT.md` reviewed by Julius — **signed off 2026-12-15**; row counts refreshed and migration state recorded after `019`.
- [x] Production constraint/index drift resolved — `019_repair_constraints.sql` was applied to production on 2026-12-15 with `scripts/db-run-migration.ts --strict` (**6/6 statements applied**) after confirming **0 orphan rows** on all four FK paths. It added and validated FKs `users(branch_id)→branches(id)` and `email_templates(branch_id)→branches(id)`, plus indexes on `email_templates(branch_id)`, `email_logs(branch_id)`, `email_logs(from_user_id)`, and `email_logs(status)`. The live schema audit now reports **22 models parsed, 37/37 FKs, 66/66 indexes — 0 drift**. `document_sequences_branch_id_fkey` from `016` remains present. The old unencrypted manual dump was deleted.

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
- `docs/RUNBOOK_BACKUP.md` — C-19 encrypted 6-hourly dump, automatic restore verification, manual drill and incident restore procedures, evidence log
- `.github/workflows/backup.yml` — scheduled encrypted logical dump, restore-before-upload, encrypted-artifact verification, 30-day private artifacts
- `scripts/backup-db.ts`, `scripts/verify-backup.ts`, `lib/backup-crypto.ts` — dump/encrypt/verify pipeline with AES-256-GCM round-trip tests; `backup-smoke` job in `ci.yml` exercises it without production credentials
- `docs/STAGING_SETUP.md` — step-by-step staging Supabase/Vercel/GitHub setup, production-shaped copy, first run and evidence
- `.github/workflows/ci.yml` — GitHub Actions CI (ubuntu + Postgres 16): sequence check, schema push, legacy-shape rewind, strict double migration rehearsal, extended schema audit, seed, typecheck, lint, tests, build, plus `backup-smoke` on two disposable PostgreSQL 17 services. No staging jobs (C-14).

## Phase 1 status (2026-12-15 gate review)

**Phase 1a — NOT MET (C-15/C-16).** Retained from the 2026-12-14 build: shell chrome, `lib/access.ts` policy, `DocumentSequence`, soft-delete/optimistic concurrency, workspace tabs, WCAG AA light-theme work. Still missing: permission sets and per-user capabilities; app/tab visibility computed from permission sets; executable access policy on every sensitive route; `tests/access/`; Opportunity registry object and generated list/record pages. The earlier "CLOSED / MET" claim is withdrawn.

**Phase 1b — CONDITIONALLY ACCEPTED (C-17).** Delivered: `<ListView>`/Kanban, saved views, column picker, CSV export, ActivityFeed, picklists, custom-field design, benchmark script. Deferred with targets: 50k virtualization/p95/custom-field filter, inline edit, custom fields, semantic stages (Phase 2 task 0), full E2E, Feed @mentions/approvals. Not deferred: CI green, integrity fixes, manual acceptance checklist. The earlier "CLOSED / MET" claim is withdrawn.

Phase 0 is **CLOSED / CONFIRMED (2026-12-15)**. Phase 1a remediation is next and must complete before Phase 2 feature code (C-12/C-15/C-16); Phase 3a remains a pure library only; Phase 4 remains blocked until Phase 1a passes. No external staging server or staging production (C-14); Vercel Preview is non-mutating only.

## Blocked / awaiting Julius

- **C-18 production deployment:** no staging or production app deployment is authorized until Julius gives the separate command. Phase 0 close-out performed database migration `019` only.
- **Phase 0 operational follow-ups (non-blocking):** ~~record the first schedule-triggered `backup.yml` run~~ **done** — run #4 (`49696499839`) fired on `schedule` at `2026-12-16T01:52:11Z` and is green; artifact `coldprime-backup-4` (122,034 bytes, 22 tables, 719 rows, expires 2027-01-15T01:53:57Z) recorded in `docs/RUNBOOK_BACKUP.md` §8. The `2026-12-15 18:00Z` slot produced no run; GitHub delayed the `00:00Z` slot to `01:52Z`, so schedule delay of ~2 h is an observed residual, not a failure. The live visual walkthrough in `docs/UI_AUDIT.md` remains under Phase 1b; the residual backup gaps (single GitHub artifact location, 30-day retention, storage objects excluded, schedule auto-disables after 60 days of repo inactivity) remain documented in `docs/RUNBOOK_BACKUP.md`.
- **I-1:** 1–2 more quotations, including one revision, plus the issued client PDF → full Phase 3 completion.
- **I-2:** resolved 2026-12-05 (see `docs/DECISIONS.md` §9).
- **I-6:** structured vendor price lists → Phase 3b.
- **I-3:** PCAB/registration per branch and client PDF layout → Phase 5.
- **I-4:** discount threshold + PO approval matrix → Phases 5, 8.
- **I-11:** **RESOLVED 2026-12-05** — continue the document-control series at **CEC0758** (last issued CEC0757); last number configurable in Setup; one shared `CEC` series at launch. Allocation lands with `DocumentSequence` in Phase 1a/3b.

## Next

Phase 0 is **closed (2026-12-15)**. Close-out record and next steps:

1. ~~Confirm CI green on `main` including `019_repair_constraints.sql`.~~ Done: runs **#37**, **#40**, **#43** (153/153 tests) and **#44** (`7fd1034`, both jobs including `backup-smoke`) are green.
2. ~~Under C-19, add the `BACKUP_DATABASE_URL` (session pooler, 5432) and `BACKUP_PASSPHRASE` repository secrets and trigger `backup.yml` once; confirm the encrypted artifact and automatic restore check.~~ **Done:** secrets added and production run #2 (2026-12-15) is green; `coldprime-backup-2` (22 tables, 718 rows) checksum verified and restored locally with the passphrase. PITR is retired and no PITR drill is required. Passphrase escrow completed 2026-12-15; temporary local copy deleted and clipboard cleared.
3. ~~Julius reviews `docs/UI_AUDIT.md` and `docs/DATA_AUDIT.md`.~~ **Done:** signed off 2026-12-15; live visual walkthrough retained as a Phase 1b follow-up.
4. ~~Apply `019_repair_constraints.sql` to production after the backup gate was evidenced and Julius gave the explicit DDL command (C-18); rerun the extended audit and record 0 drift.~~ **Done:** applied 2026-12-15, 6/6 statements, 0 orphan rows pre-checked, live audit **37/37 FKs, 66/66 indexes, 0 drift**; post-migration `backup.yml` run #3 green; old unencrypted manual dump deleted.
5. Do not create a staging Supabase/Vercel project; C-14 remains in force until Julius reopens it.
6. ~~Observe the first schedule-triggered `backup.yml` run (18:00 UTC slot) and record it in `docs/RUNBOOK_BACKUP.md` §8; investigate if the schedule still does not fire.~~ **Done:** run #4 (`49696499839`) fired on `schedule` (`2026-12-16T01:52:11Z`, delayed from the `00:00Z` slot), is green, and is recorded in §8 with artifact `coldprime-backup-4`.
7. Begin **Phase 1a remediation** (C-15/C-16): permission-set schema/migration, server-side effective capability resolution, app/tab visibility from capabilities, executable access enforcement on every sensitive route, `tests/access/`, Opportunity registry adapter with generated list/record pages, and corrected Phase 1a report. Phase 2 feature code remains blocked until Phase 1a passes; Phase 2 task 0 will use semantic stages and the expand-contract `leads_legacy` migration.
