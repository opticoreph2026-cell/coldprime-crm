# PHASE REPORT — Phase 0: Stabilize

Release: R1 (Revenue spine) · Cut line: Phases 0–6
Status: **IN PROGRESS — no external staging (C-14).** CI run **#37** (`74f4c9b`) is green on `main`: legacy-shape rewind, strict double application of `014`–`019`, extended schema audit (columns/FKs/indexes), seed, typecheck, lint, 143 tests and build all passed. CI run **#40** (`2a8b3ee`) is green with both jobs, including the new `backup-smoke` job. Migration `019_repair_constraints.sql` is rehearsed in CI and closes the six production FK/index drifts, but it is not applied to production yet. A pre-migration logical dump (`coldprime-2026-12-14.dump`, 22 tables, SHA-256 + manifest) was created and restored into a disposable local PostgreSQL 17.12 database: all 18 key row counts matched and the app smoke test passed. PITR is **retired under C-19** (paid add-on); the backup gate is now a 6-hourly encrypted logical-dump pipeline (`.github/workflows/backup.yml`) with automatic restore verification, proven locally against production (22 tables, 718 rows, checksum verified) and exercised in CI by the new `backup-smoke` job. Remaining owner close-out: UI/data audit sign-off and applying `019`. The backup passphrase escrow was completed on 2026-12-15 (stored in the owner's password manager; temporary local copy deleted and clipboard cleared). There is no staging server or staging production.
Created: 2026-11-24 · Updated: 2026-12-15

## Exit gate (per master §5)

- [x] CI green on `main` — run **#37** (`74f4c9b`, 2026-12-15) conclusion **success** on the latest code+docs push. Run #34 (`64783d0`) was the first green run since `016`; runs #30–#33 failed at `016`; run #35 was cancelled at Build when a newer docs push superseded it. Run #37 covers the dollar-quote-aware splitter, legacy-shape rewind (including the 6 drift constraints/indexes), strict double rehearsal of `014`–`019`, extended FK/index audit, seed, typecheck, lint, 143 tests and build. Run **#40** (`2a8b3ee`) is green on the backup pipeline: **147/147 tests**, and the `backup-smoke` job passed in 85 s (seeded PostgreSQL 17 source → dump → restore → encrypt → decrypt → restore → manifest check).
- [x] `npm audit --omit=dev` meets the written gate: **0 critical, 0 high, 6 moderate** (`exceljs → archiver → archiver-utils/glob/rimraf/zip-stream`). The earlier "0 vulnerabilities" claim in this report was stale. `npm audit fix --force` would downgrade `exceljs` to 0.3.0, so it is not applied.
- [x] `npx tsc --noEmit` clean
- [x] `npm run lint` — 0 errors, 5 warnings (`lib/outbox.test.ts`)
- [x] `npm test` — current suite **147/147 passing** (19 files), including the Phase 3a pricing tests, 8 SQL-statement splitter tests, and 4 backup-crypto round-trip/tamper tests; Phase 0 baseline was 71/71.
- [x] Migration sequence check passes (19 sequential files, `001`–`019`)
- [x] CI DB & migration rehearsal — `.github/workflows/ci.yml` runs `db:check`, `prisma db push`, rewinds the ephemeral database to its pre-014 shape, applies every patch from `014` onward strictly twice (correctness + idempotence), runs the extended `db-schema-audit.ts` (columns, FKs, indexes), and seeds. Green on run #37 for `014`–`019`, including the deliberately rewound `019` constraints/indexes. There are no staging jobs (C-14).
- [x] Backup + tested restore drill documented — **PASS for the drill, production run, and passphrase escrow (2026-12-15).** Manual pre-migration dump `coldprime-2026-12-14.dump` (427,316 bytes, 22 public tables, 630 TOC entries, SHA-256 `7e7bf2ad…1451c55ac`, manifest) at `C:\Users\Coldprime Sales\Documents\Coldprime-Backups\2026-12-15`; restored into a disposable local PostgreSQL 17.12 database: 22 public tables, all 18 key row counts matched, schema audit reproduced the same 6 known drifts, and login + `/api/companies` + `/companies` + `/dashboard` smoke passed. Under **C-19**, PITR is retired and the automated pipeline is implemented: `backup.yml` produces an encrypted dump every 6 hours, restores it before upload, and verifies the encrypted artifact again; `backup-smoke` runs the same pipeline in CI. Local proof against production: 22 tables, 718 rows, SHA-256 `19fe1464…b0c0ec`, plaintext deleted. Recorded in `docs/RUNBOOK_BACKUP.md` §8. Production run #2 (2026-12-15, `49472800101`) is green: `coldprime-backup-2` (119,961 bytes, expires 2027-01-14), 22 tables, 718 rows, checksum verified, and the artifact restored locally with the passphrase. Passphrase escrow completed 2026-12-15: stored in the owner's password manager; temporary local copy deleted and clipboard cleared.
- [ ] `docs/UI_AUDIT.md` reviewed by Julius — exists; live screenshots/walkthrough pending.
- [ ] `docs/DATA_AUDIT.md` reviewed by Julius — exists; review not recorded.
- [ ] Production constraint/index drift resolved — the extended audit on 2026-12-15 found 6 drifts on live Supabase: missing FKs `users(branch_id)→branches(id)` and `email_templates(branch_id)→branches(id)`, and missing indexes on `email_templates(branch_id)`, `email_logs(branch_id)`, `email_logs(from_user_id)`, `email_logs(status)`. `019_repair_constraints.sql` is prepared and idempotent; pre-checks found **0 orphan rows** for all four FK paths. The `document_sequences_branch_id_fkey` from `016` **is present**. `019` is not applied to production; no production DDL until the C-19 backup gate is evidenced and Julius gives the explicit DDL command (C-18).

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

Phase 2 is blocked until Phase 0 is confirmed. Phase 3a remains a pure library only; Phase 4 remains blocked until Phase 1a passes.

## Blocked / awaiting Julius

- **Phase 0 close-out:** CI green including `backup-smoke`; production `backup.yml` run #2 green (`coldprime-backup-2` verified locally); passphrase escrow completed 2026-12-15; review `docs/UI_AUDIT.md` and `docs/DATA_AUDIT.md`; resolve or explicitly defer the six production FK/index drifts. No external staging server or staging production (C-14); Vercel Preview is non-mutating only.
- **I-1:** 1–2 more quotations, including one revision, plus the issued client PDF → full Phase 3 completion.
- **I-2:** resolved 2026-12-05 (see `docs/DECISIONS.md` §9).
- **I-6:** structured vendor price lists → Phase 3b.
- **I-3:** PCAB/registration per branch and client PDF layout → Phase 5.
- **I-4:** discount threshold + PO approval matrix → Phases 5, 8.
- **I-11:** **RESOLVED 2026-12-05** — continue the document-control series at **CEC0758** (last issued CEC0757); last number configurable in Setup; one shared `CEC` series at launch. Allocation lands with `DocumentSequence` in Phase 1a/3b.

## Next

The remaining **Phase 0 close-out** items are:

1. ~~Confirm CI green on `main` including `019_repair_constraints.sql`.~~ Done: run **#37** (`74f4c9b`) is green with `014`–`019` rehearsed.
2. ~~Under C-19, add the `BACKUP_DATABASE_URL` (session pooler, 5432) and `BACKUP_PASSPHRASE` repository secrets and trigger `backup.yml` once; confirm the encrypted artifact and automatic restore check.~~ **Done:** secrets added and production run #2 (2026-12-15) is green; `coldprime-backup-2` (22 tables, 718 rows) checksum verified and restored locally with the passphrase. PITR is retired and no PITR drill is required. Passphrase escrow completed 2026-12-15: stored in the owner's password manager; temporary local copy deleted and clipboard cleared.
3. Julius reviews `docs/UI_AUDIT.md` and `docs/DATA_AUDIT.md`.
4. The first production backup run is green. Apply `019_repair_constraints.sql` to production only after Julius gives the explicit DDL command (C-18); then rerun the extended audit and record 0 drift. No production DDL before then.
5. Do not create a staging Supabase/Vercel project; C-14 remains in force until Julius reopens it.
