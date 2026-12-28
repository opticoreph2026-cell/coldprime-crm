# DECISIONS — Coldprime Platform

- **Created:** 2026-11-24
- **Document hierarchy (per master §0/line 8):** `COLDPRIME_MASTER_INSTRUCTIONS.md` > `COLDPRIME_FEATURE_SPEC.md` > `ARCHITECTURE_AUDIT.md`
- **Current codebase baseline:** `0f11172` (Phase 0 + Phase 1 shell slices 1–16)
- **Status:** Phase 0 exit gate is **CLOSED / CONFIRMED (2026-12-15)**. External staging is bypassed by C-14: no staging server or staging production; CI Postgres runs the migration/schema/seed rehearsal and Vercel Preview is non-mutating only. Production backup runs #2 (pre-`019`, `49472800101`) and #3 (post-`019`, `49594627873`) are green; passphrase escrow completed 2026-12-15 (password manager; temporary local copy deleted and clipboard cleared); `019_repair_constraints.sql` applied to production on 2026-12-15 (6/6 statements, live schema audit 37/37 FKs and 66/66 indexes, **0 drift**); `UI_AUDIT.md`/`DATA_AUDIT.md` signed off; old unencrypted manual dump deleted. PITR is retired by C-19. Phase 1a exit gate is **MET (2026-12-16)**: stackable permission sets with server-resolved capabilities, capability-driven app/tab visibility and page guards, executable method-level access matrix enforced on every API handler, FLS egress tests, transitional `opportunity` registry object with list/record pages, and `tests/access/`. CI run **49727156391** on `cb5a10a` is green (migration rehearsal rewound 7 tables, applied `014`–`020` strictly twice, schema audit 0 drift, 185/185 tests, build, backup-smoke). Migration `020_permission_sets.sql` was applied to production on 2026-12-17 immediately after fresh encrypted backup `coldprime-backup-7` (run `49976353309`, 22 tables, 720 rows, verified); strict execution applied 6/6 statements and the live schema audit then parsed **25 models, 40/40 FKs, 69/69 indexes — 0 drift**. On Julius's explicit "do it now" instruction covering migration, deploy, UI acceptance, and Phase 2, the app was deployed to production (`dpl_8GLQ38kb9VBAaGTobPAaAJ6SkBS9`, aliased `https://coldprime-crm.vercel.app`) and production smoke/UI acceptance passed (dashboard, Opportunities, `/leads` redirect, Contacts/contact record, Permission Sets + create modal, Users, Emails). Phase 1b is **CONDITIONALLY ACCEPTED** under C-17. Phase 2 was built and rehearsed (`ac37ad4`/`e84435d`, CI runs `50004234775`/`50004879174` green) and rolled out to production on 2026-12-17: Vercel auto-deployed Phase 2 code before the DB migration, causing the dashboard 500; on Julius's explicit “proceed” command production was fixed forward without rollback with verified backup `coldprime-backup-9` (run `50008658415`), `021_phase2_deal_spine.sql --strict --transactional` (52/52 statements), reconciliation verify, live audit 29 models / 57/57 FKs / 97/97 indexes / 0 drift, and smoke passing (mailbox endpoints degraded by invalid Gmail app-password credentials, now returned as safe `MAILBOX_AUTH_FAILED` errors). Current production deployment is `dpl_DoScTrGN3vgswVn6m59X7xpVVm5r` (commit `67f36a6`, 2026-12-18 branding release with supplied original logo and **“Engineered HVAC & Indoor Air Quality Solutions”** tagline); `.vercelignore` now excludes local env/baseline artifacts from CLI source uploads. Pushes to `main` create Previews rather than auto-updating production, so production updates remain gated. Phase 4 has not started. Phase 3a remains a pure library (CI green on `5c1a496`). Evidence: `docs/PHASE_REPORTS/phase-0.md`, `phase-1a.md`, `phase-1b.md`, `phase-3a.md`, and §10 below. Release A/B (email subsystem removal + Salesforce-style restructure) is **PRODUCTION LIVE (2026-12-19)** under Julius's explicit C-18 permission: fresh verified encrypted backup `coldprime-backup-17` (run `50450324122`, artifact `17293459804`, 29 tables, 757 rows) → `022_salesforce_restructure.sql` (22/22) then `023_reset_business_data.sql` (19/19) `--strict --transactional` → schema audit **28 models, 57/57 FKs, 97/97 indexes, 0 drift** and approved business-data reset verified (preserved branches 2, users 3, status definitions 160, document sequence 1, audit logs 255) → production deployment `dpl_5G5ZAv9Zdmse9P2626HmESo4Eth1` (commit `bc9f903`, aliased `coldprime-crm.vercel.app`) → read-only production smoke green (dashboard/APIs/pages 200, redirects 308, protected paths 307 to `/login`, layout 10/10). Evidence: `docs/PHASE_REPORTS/release-restructure.md`.

---

## 1. Input register (master §2)

Legend: **BLOCKED** = needed from Julius/Accounting, no default allowed · **DEFAULTED** = a default is recorded and will be used unless Julius overrides · **RESOLVED** · **OPEN (decide by)**

| ID | Input | Needed before | Status | Notes / action |
|---|---|---|---|---|
| I-1 | Sample real quotations: client PDF + Excel BOQ/costing (e.g. CEC0622) | Phase 3 | **PARTIAL** (2026-12-05) | Received `CEC0622_Cebu_Doctors_Quotation_Automated.xlsx` and analysed it in `docs/reference/QUOTATION_WORKBOOK_ANALYSIS.md` (sanitized; full figures kept outside the repo). Still request 1–2 more quotations, including one with a revision, and the issued Coldprime client PDF. The Daikin PDFs in Downloads are **vendor** quotations, not the client PDF. |
| I-2 | Pricing rules: "supplier-discount spread", markup tables (materials/labor/lumps), rounding, discount-line behavior | Phase 3 | **RESOLVED** (2026-12-05) | Julius answered the workbook questions. Equipment SRP = internal ÷ (1 − vendor %); client discount = equipment material only; materials/labor × category mark-up; 12% VAT computed once on the net total; **centavo-per-line** production rounding (half away from zero), with legacy-unrounded mode only for workbook parity. Full decisions in §9; sanitized workbook analysis in `docs/reference/QUOTATION_WORKBOOK_ANALYSIS.md`. |
| I-3 | Terms 1–12 text, bank details, PCAB/TIN/registration per branch, client PDF layout reference | Phase 5 | **PARTIAL** (2026-12-05) | T&Cs 1–12, bank details, signatories, VAT TIN and letterhead found in the CEC0622 workbook; bank/signatory values will live in Setup, not the repo. Still need PCAB/registration per branch and the issued client PDF. |
| I-4 | Approval thresholds: discount threshold (Sales Manager), PO approval matrix by amount, approvers | Phases 5, 8 | **BLOCKED** (placeholders permitted) | Will seed Setup with values marked `UNCONFIRMED`; approval chains stay disabled in production until confirmed. |
| I-5 | App split | Phase 1 | **RESOLVED** (2026-11-24) | **6 sections:** Sales · Design · Purchasing · Operations · Projects · Admin/Setup. Billing & Collections is a tab group inside Projects (C-11). |
| I-6 | First vendor price lists (names, formats, samples) | Phase 3 | **PARTIAL** (2026-12-05) | Vendor quotation PDFs for the Cebu project (Daikin VRV and DX) are available locally and can seed the first price list, subject to confirmation. Still need structured price lists and other vendors. Default until then: seed from existing data only (1 vendor, 1 product, 1 vendor material) — see §2. |
| I-7 | Accounting software (export layout) | Phase 6 | **BLOCKED** (default allowed) | Default: generic CSV/XLSX with documented columns until the software is named. |
| I-8 | Withholding-agent status + BIR e-invoicing coverage (Accounting) | Phase 6 | **BLOCKED** (default allowed) | Default: structured invoice fields + issuance log built, switched **off** per branch. B8 is Must in Phase 6; raise with Accounting at Phase 6 start. |
| I-9 | Field mode (mobile/offline) in v1? | End of Phase 6 | **OPEN** (decide by) | Default: **not in Release 1**; pulled forward as its own phase only if confirmed (master §Phase 10). |
| I-10 | Hosting target, private object storage, expected user count/roles, backup target | Phase 0 | **RESOLVED** (2026-11-24) | See §7. Vercel (stay) · **Supabase Storage** with signed URLs · **separate Supabase project** for staging · **encrypted logical dumps** (PITR retired by C-19: RPO ≤ 6 h, RTO ≤ 2 h) · **11–30 users at R1 go-live** (~13 roles → permission sets) |
| I-11 | Quote-number source: highest issued number across Cebu and Manila; one shared series or branch-specific prefixes | Phase 3a (input); Phase 3b (allocation) | **RESOLVED** (2026-12-05) | Julius confirmed the document-control series continues at **CEC0758** (last issued = **CEC0757**). The last number is a configurable Setup value, so a new series can start at **CEC0000** if required. Active launch series: **one shared `CEC` sequence** across Cebu and Manila; branch is recorded on the quote. Per-branch series remain configurable in Setup. Allocation is transactional in `DocumentSequence` (Phase 1a/3b). |

---

## 2. Current production data profile (read-only snapshot, 2026-11-24)

| Table | Rows |
|---|---|
| Users | 3 (1 HEAD_ADMIN, 2 STAFF) |
| Branches | 2 |
| Companies | 129 |
| Contacts | 15 |
| **Leads** | **0** |
| **Projects** | **0** |
| **Activities** | **0** |
| Products | 1 |
| Vendors / Vendor materials | 1 / 1 |
| Documents | 0 |
| Email logs / templates | 154 / 22 |
| Audit logs | 230 |
| Leads with `estimatedValue` / linked to company | 0 / 0 |

**Implications (record now, verify in Phase 0 `docs/DATA_AUDIT.md`):**
1. **C-1 (Lead → Opportunity) is low-risk today** — there are zero leads, so no `legacy_amount` reconciliation is needed unless data is entered before Phase 2. Recommend a temporary "no new deals" guideline or accept re-entry; decide with Julius.
2. **Phase 9 has no legacy projects** to migrate; Phase 3's item master has essentially nothing to migrate (1 product) — the real work is the new import (I-6).
3. The 129 companies are the only meaningful dataset; Phase 2 account-role work must handle them (type/industry mapping) — profile in `docs/DATA_AUDIT.md`.
4. 154 email logs + 230 audit rows must survive the Phase 2 table/model rename (`Lead` → `Opportunity` touches only the lead table; email logs unaffected).

---

## 3. Accepted deliberate changes from the spec (master §9)

C-1 (Lead→Opportunity moved to Phase 2), C-2 (Phase 1 split 1a/1b, registry for 3 objects first), C-3 (release cut line R1 = Phases 0–6), C-4 (central access policy layer + path-by-path test matrix, incl. audit masking/search/exports/reports), C-5 (B8 e-invoicing Must in Phase 6, default off), C-6 (S10/Q12→Phase 12; S13→Phase 2; S12/P11/O10 deferred), C-7 ("Feed" not "Chatter"), C-8 (custom-field indexing design + 50k-row benchmark in Phase 1b), C-9 (input→phase mapping), C-10 (extra blocking inputs §2), C-11 (one website, 6 sections, Billing inside Projects).

All C-1…C-11 accepted as written. No reinterpretation.

**C-12 — Phase 3a before Phase 2 (accepted with conditions, 2026-12-05).** Phase 3a is a pure library: no UI, no database, no migrations, and no dependency on Phase 0 or Phase 1. Phase 1a/1b gates are **deferred, not waived**. Phase 3a may merge behind CI, but nothing deploys and Phase 2 does not start until Phase 0 is confirmed. Phase 4 (the builder) needs the Phase 1a shell and object registry and remains blocked until Phase 1a passes. Full conditions in §9.10.

**C-13 — golden-test evidence (ACCEPTED, 2026-12-05).** Master Phase 3 asks golden tests built from real quotations and reproduced to the centavo. Production per-line rounding deliberately deviates from the workbook, and the real fixture must stay private. Accepted approach: `legacy-unrounded` parity on the private CEC0622 fixture; synthetic golden tests in CI; the production deviation is documented. The real workbook and centavo-level snapshot stay outside the repo.

**C-14 — full staging bypass (ACCEPTED, 2026-12-15, revised).** No external staging environment is created or used: no staging Supabase project, no staging Vercel project, and no staging deployment. Build and validate through local checks, ephemeral CI Postgres 16, and non-mutating Vercel Preview only. Production becomes the first persistent deployed environment; that risk is accepted. Vercel Preview must never point at the production database or run migrations. The bypass does **not** waive backups or the restore drill (PITR specifically was replaced by C-19 on 2026-12-15), a fresh pre-migration dump, CI green, typecheck, lint, build, tests, access checks, permission sets, or the UI/data audit reviews. Reopen this decision before creating any staging environment.

**C-15 — permission sets and app visibility are mandatory in Phase 1a (ACCEPTED, 2026-12-15).** "Apps visible to a user match their permission sets" must be satisfied before Phase 1a closes. Keep `User.role` as a base profile if useful, but add Salesforce-style stackable permission sets per feature spec §5, resolve effective capabilities on the server, and compute app/tab visibility from those capabilities. The central access policy must be executable on every sensitive route, not documentation only, and `tests/access/` must exercise real routes and protected fields. *Implemented 2026-12-16 (Phase 1a):* `PermissionSet`/`PermissionSetCapability`/`UserPermissionSet` (migration `020`), string capabilities with additive-only union of role + active sets resolved live from the DB (`lib/access-server.ts`), `permission-sets.manage` (HEAD_ADMIN-only) for set CRUD/assignment, `users.delete` split from `users.manage`, `emails.manage` kept for HEAD_ADMIN/BRANCH_ADMIN, full method-level `ROUTE_ACCESS_MATRIX` with drift guard, `tests/access/{route-matrix,handlers,visibility}.test.ts`. Sets are globally scoped with no deny overrides.

**C-16 — Opportunity registry object must be exposed in Phase 1a (ACCEPTED, 2026-12-15).** Add an `opportunity` object to the registry now. C-1 keeps the physical `Lead` → `Opportunity` model rename in Phase 2, so Phase 1a uses an interim adapter backed by existing `Lead` records, with Opportunity labels, list/record pages, search entries, and quick actions. Phase 2 replaces the adapter with the renamed model while preserving ids, audit history, and import provenance. *Implemented 2026-12-16 (Phase 1a):* `lib/objects.ts` exposes `opportunity` (`apiBase: "/api/leads"`) and hides `lead`; `/opportunities` list and `/opportunities/[id]` record pages replace Leads; `/leads` redirects to `/opportunities` preserving query; search returns `entity: "opportunity"` with `/opportunities/<id>`; quick create, command palette, dashboard, company tab, and status labels use Opportunity. A Contact record page (`/contacts/[id]`) fills the remaining registry gap.

**C-17 — Phase 1b written deferral (ACCEPTED, 2026-12-15).** Phase 1b is **CONDITIONALLY ACCEPTED**, never "CLOSED / MET". Deferred with targets: full 50k interactive ListView (virtualization, p95, custom-field filter) → Phase 1c/before Phase 2 list-heavy UAT; inline edit → Phase 2; full custom fields and indexing → Phase 2; semantic stages/probabilities → Phase 2 task 0 (before deal-spine work); full E2E suite → before Phase 2 UAT (manual acceptance checklist plus smoke coverage remains); Feed @mentions and approvals shell → Phase 2/5. Not deferred: CI green, permission sets/app visibility, Opportunity registry exposure, access enforcement/tests, soft-delete/concurrency/saved-view/sequence fixes, and the Phase 0 backup/restore gate (C-19).

**C-18 — deployment command remains with Julius (ACCEPTED, 2026-12-15).** No staging or production deployment is authorized by C-14. Julius gives a separate command before the first production deploy. Until then, work stays in branches, CI, local verification, and non-mutating previews.

**C-19 — PITR retired; encrypted logical-dump backup gate (ACCEPTED, 2026-12-15).** Supabase Point-in-Time Recovery is a paid add-on and is not enabled. The owner accepts a 6-hour RPO and the loss of minute-level recovery. The Phase 0 backup gate is instead satisfied by `.github/workflows/backup.yml`: every 6 hours it dumps the `public` schema, restores the plaintext dump into a disposable PostgreSQL 17 service, derives the manifest from that restore, deletes the plaintext, encrypts with AES-256-GCM under `BACKUP_PASSPHRASE`, verifies the encrypted artifact with a second restore, and uploads only encrypted files as 30-day private GitHub Actions artifacts. A `backup-smoke` CI job exercises the same pipeline without production credentials. This removes the PITR enablement and PITR drill items; it does not remove the dump, checksum, encryption, automatic restore-verification, evidence, or quarterly manual-drill requirements. Reopen this decision before enabling PITR or accepting a different RPO.

---

## 4. Release cut line (master §4) — proposed, awaiting confirmation

| Release | Phases | Content | Go-live |
|---|---|---|---|
| R1 — Revenue spine | 0–6 | Shell, permissions/FLS, Setup, Lead→Opportunity→quotation→customer PO→Won→invoices/collections/2307 | **Yes (first production)** |
| R2 — Design & Purchasing | 7–8 | Design requests/schedules/take-offs/VE; requisition→RFQ→canvass→PO→receiving | Yes |
| R3 — Delivery | 9–10 | Projects full, Operations, field mode (if I-9) | Yes |
| R4 — Intelligence | 11–13 | Automations, builders, targets, hardening | Yes |

Working plan confirmed by C-3. R1 is the first production release; Phase 0 was confirmed on 2026-12-15 and the Phase 1a gate was met on 2026-12-16 (C-12/C-15/C-16). Phase 2 started on 2026-12-17 under Julius's instruction and was rolled out to production that day after fix-forward migration (see §6 and §10).

---

## 5. Working agreements (acknowledged)

- One phase at a time; no phase starts before the previous exit gate is met **and Julius confirms**. **Exception:** C-12 allows Phase 3a to merge behind CI before Phase 0/1 gates close; it does not waive those gates, does not deploy, and does not unblock Phase 2 or Phase 4.
- Stop-and-ask triggers: unwritten pricing rules, tax/BIR questions, permission/threshold decisions, destructive migrations, document conflicts.
- Every mutation keeps the pattern: auth → branch → permission → zod → scoped query → 404 → audit.
- FLS server-side only; cost never in client DTOs without capability.
- Forward-only migrations, rehearsed on a production-shaped copy, with rollback notes.
- Tests ship with code (unit, golden pricing, E2E, access matrix); no skipped/failing tests at a gate.
- No new inline-style helpers; no hard-coded status names/tax rates/thresholds/numbering.
- Original branding; "Feed" not "Chatter"; no Salesforce marks in UI.
- Docs are deliverables; phase report in `docs/PHASE_REPORTS/phase-N.md`.

---

## 6. Change log

| Date | Change | By |
|---|---|---|
| 2026-12-28 | **Full Platform Production Rollout (Part 1 + Phases 5–13, `028`–`032`) LIVE & VERIFIED (`9b0a8ec`):** Verified Backup run `52225730902` (`success`) and CI run `52222285725` (`success`) -> applied `028` (`14/14`), `029` (`29/29`), `030` (`25/25`), `031` (`33/33`), and `032` (`20/20`) `--strict --transactional` -> live `db-schema-audit.ts` matched **56 models, 136/136 FKs, 194/194 indexes (0 drift)** -> initialized `branch_profiles` for Cebu Office & Manila Office (blank `vatTin`/`pcabLicense`/`secReg`/`termsItems`, approval thresholds seeded and disabled) + `document_sequences` (`design:DES`, `inv:SI`, `po:PO`, `quote:CEC`, `srv:SRV`) -> promoted `dpl_HASupVPFyLvi5PHXNudkpJ95U3DS` (`9b0a8ec`) to production (`Cg42XGyg1Fap9BWYxyRb5rVbUdFN`) -> live HTTP smoke returned `200` on public assets/login and `307` auth redirects on all protected pages/APIs with zero `5xx`. | Julius / Antigravity |
| 2026-12-28 | Completed Releases R2–R4 (Phases 7–13): Design Drawings/Costing & Purchase Orders (`030`), Operations Warehouses/Inventory/Crews/Service Tickets & Project Schedule (`031`), and Workflow Automations, Custom Fields, Report Builder & Sales Targets (`032`). | Julius / Antigravity |
| 2026-12-28 | Part 1 Sales/Status/Route polish + Phase 5 (Setup Branch Identity/Terms/PDF/Approvals, `028`) + Phase 6 (Billing Milestones, Invoices, Collections, BIR Form 2307 CWT, I-7 Accounting Export, `029`) completed Release 1 locally and passed `npm run db:check` (29 sequential SQL migrations), `tsc --noEmit`, `eslint .` (0 errors), and `vitest run` (`42` files / `263` tests passing). | Julius / Antigravity |
| 2026-12-27 | Sales lifecycle `027_sales_lifecycle_sync.sql` production rollout + Quotation/UI/Task-Assignment audit: verified encrypted backup `52127818180` (`1m34s`) -> `027_sales_lifecycle_sync.sql --strict --transactional` (`25/25`) -> live schema audit **35 models, 79/79 FKs, 124/124 indexes, 0 drift** -> live HTTP sweep clean across all pages/APIs. Added Salesforce + ClickUp task/owner assignment (`ownerId` Sales Owner pickers on Leads Convert & Opportunities synced with `assignedTo`, interactive click-to-advance `RecordPath`, Opportunity inline `ActivityFeed` + Task assignment, `PUT /api/activities/[id]` reassignment notifications + completion automation, ClickUp-style `/activities` My Tasks + Assigned Quotations workspace, Quotation "Assign to me" + issuance linter gate + auto-freeze + modal `createPortal`/scroll fix). | Julius / Antigravity |
| 2026-11-24 | File created; input register seeded; data profile recorded; cut line proposed | OpenCode |
| 2026-11-24 | I-10 resolved by Julius (hosting, storage, staging, backups, headcount) | Julius |
| 2026-11-24 | DOC-01 conflicts resolved in Phase 0 (templates path, bulk send flag, SEED_KEY) | OpenCode |
| 2026-12-05 | I-1/I-2/I-3 updated after analysing CEC0622 quotation workbook; rules recorded in `docs/reference/QUOTATION_WORKBOOK_ANALYSIS.md` | OpenCode |
| 2026-12-05 | I-2 resolved by Julius: A1–A6, B1–B4, C1–C10, D1–D5 recorded in §9; rounding corrections accepted; 75% labor seeded as editable scenario default; C-12 accepted with conditions; C-13 proposed; I-11 added; Phase 0/1a/1b status recorded in §10 | Julius / OpenCode |
| 2026-12-05 | Phase 3a pure pricing library built; CI run **47481866763** (run #21) on `5c1a496` green; report recorded in `docs/PHASE_REPORTS/phase-3a.md` | OpenCode |
| 2026-12-05 | I-11 resolved: next document-control number **CEC0758** (last issued CEC0757); last number configurable in Setup; one shared `CEC` series at launch | Julius / OpenCode |
| 2026-12-05 | C-13 accepted (private legacy parity + synthetic CI goldens + documented production deviation); 75% labor-counted scenario confirmed intentional and kept editable | Julius / OpenCode |
| 2026-12-15 | Gate review of commits `fc33d3a`–`7bc0efb`: Phase 1a/1b "CLOSED/MET" claims rejected; CI red at `016` migration rehearsal. Julius recorded C-14 (full staging bypass), C-15 (permission sets mandatory), C-16 (Opportunity registry now via interim Lead adapter), C-17 (Phase 1b deferral → conditionally accepted), C-18 (no deploy without command) | Julius / OpenCode |
| 2026-12-16 | Phase 1a remediation complete and gate **MET** (`cb5a10a`): stackable permission sets + live server-resolved capabilities, capability-driven app/tab/quick-create visibility + page guards, method-level route access matrix enforced on all API handlers, FLS egress, Opportunity adapter list/record pages + Contact record page, `tests/access/` drift/handler/visibility tests, migration `020_permission_sets.sql` rehearsed in CI. CI run **49727156391** on `cb5a10a` green (both jobs, migration passes 1–2 including `020`, schema audit 0 drift, 185/185 tests, build). Report: `docs/PHASE_REPORTS/phase-1a.md` | OpenCode |
| 2026-12-17 | On Julius's command: fresh production backup `coldprime-backup-7` (run `49976353309`, 22 tables, 720 rows, verified) then strict migration `020_permission_sets.sql` applied to production (6/6 statements); live schema audit **25 models, 40/40 FKs, 69/69 indexes, 0 drift**. Production deploy `dpl_8GLQ38kb9VBAaGTobPAaAJ6SkBS9` (commit `0bccda4`) ready and aliased `https://coldprime-crm.vercel.app`; production smoke + read-only UI acceptance passed (login, dashboard, Opportunities, `/leads` → `/opportunities`, Contacts + record, Permission Sets + create modal, Users, Emails). Phase 2 work started under the same instruction | Julius / OpenCode |
| 2026-12-21 | Bundled Phase 3b + Phase 4 production rollout & Quotation logic fixes (`7ac61e0`, `f8a40a3`): shared `MoneyInput`/`IntegerInput` + centavo fix; pre-hydration `<BootSplash />` + page transitions; `Notification` center + bell/toast/sound (`024`); Opportunity Financial Summary + quote-linked `409 QUOTE_LOCKED` (`024`); Item Master & Price Book (`025`); Commercial Quotation Builder (`026`) with `quote:CEC` (`CEC0758+`), revisions/diff, option groups, clone/template, BOQ Excel round-trip, and 700-line perf gate (< 1s). Fix commit `f8a40a3` resolved cross-branch `HEAD_ADMIN` Opportunity/template linking, decimal normalization + direct Freeze save, zero-qty BOQ import, and `Quantity` input formatting. Encrypted backup run `50725645650` verified → additive migrations `024` (6/6), `025` (8/8), `026` (17/17) applied `--strict --transactional` → live schema audit **35 models, 75/75 FKs, 120/120 indexes, 0 drift** → `quote:CEC` confirmed at `757` → CI run `50725609461` green (`2m54s`) → promoted `f8a40a3` (`P9q6DyEV3a1i6VUqAB3poHEZLgvU`) to `https://coldprime-crm.vercel.app`; read-only production smoke checks green (`200` public/assets, `307` auth-gated routes). Report: `docs/PHASE_REPORTS/phase-4.md`. | Julius / OpenCode |
| 2026-12-19 | Release A/B implementation committed as `c63a165`: email subsystem removed (routes/APIs/templates/logs/mailbox/bulk send/opt-out/crons/deps; `/emails*` & `/email-templates*` redirect to `/dashboard`; manual Email activity retained; `email.send_single` removed from outbox automation whitelist); Salesforce-style restructure adds first-class Accreditation (`/accreditations`, `/api/accreditations`), `/leads/[id]`, `/projects/[id]`, Account-style Company record page, saved-view `companyId` filters, schema/migration `022_salesforce_restructure.sql`, business-data reset `023_reset_business_data.sql`, reference-only seed, redirects `/bids*` → `/opportunities*` and `/accreditation*` → `/accreditations*`, rewritten CI migration rehearsal, and updated README/staging docs. Local gates green (prisma validate, 23 migrations, tsc, lint 0 errors, 29 files / 228 tests, 58-page build); local PostgreSQL 16 full rehearsal green (rewind → 014–020 → fixture → 021 reconcile → second pass → 022 22/22 + 32 assertions → 023 19/19 → second pass → schema audit 28 models/57 FKs/97 indexes/0 drift → seed → restructure smoke → Phase 2 integration 169 assertions). CI run **50449111052** on `c63a165` green (both jobs). Non-mutating Vercel Preview `dpl_GULQaBLZ8PMGdi2XczhpTkZEcm6s` (`READY`): `/login`, manifest, logo 200; `/emails*`, `/email-templates*`, `/bids*`, `/accreditation*` redirects 308 as expected; protected paths 307 to `/login`; `/api/auth/csrf` 500 `MissingSecret` because the Preview environment has no env vars (not configured, never pointed at production). Production remains untouched at pre-`022`; rollout awaits Julius's explicit C-18 command. Report: `docs/PHASE_REPORTS/release-restructure.md`. | OpenCode |
| 2026-12-19 | On Julius's explicit C-18 permission ("I give you permission"): production rollout of Release A/B executed. Fresh verified encrypted backup `coldprime-backup-17` (run `50450324122`, artifact `17293459804`, `coldprime-2026-12-19T05-44-16-476Z.dump.enc`, 29 tables, 757 rows) → read-only preflight (29 tables, pre-022 shape; 129 companies, 15 contacts, 1 opportunity, 18 email templates, 154 email logs, preserved branches 2/users 3/status definitions 160/document sequences 1/audit logs 255) → `022_salesforce_restructure.sql --strict --transactional` **22/22** → schema audit **28/57/97/0 drift**, email tables/columns/enum removed, `accreditations` created → `023_reset_business_data.sql --strict --transactional` **19/19** (one pre-connect TLS `ECONNRESET` before any writes; read-only check confirmed unchanged counts; retry succeeded) → post-reset schema audit **28/57/97/0 drift**, approved delete-list tables zero, preserved data unchanged → production deployment `dpl_5G5ZAv9Zdmse9P2626HmESo4Eth1` (commit `bc9f903`, READY `2026-12-19T05:45:23Z`, aliased `coldprime-crm.vercel.app`) → read-only production smoke green (dashboard, restructure, sweep, layout scripts; 200s/no 5xx; 308 redirects; 307 protected routes; assets/manifest/csrf 200). Timeline note: deployment became READY during the rollout window before migrations completed; no production error logs were recorded and all post-migration smoke passed. Restore point: `coldprime-backup-17` (expires 2027-01-18). Report: `docs/PHASE_REPORTS/release-restructure.md`. | OpenCode |
| 2026-12-18 | Branding release: replaced the recreated IAQ vector with the supplied original logo (`public/brand/Coldprime Logo.png`), regenerated PNG/icon/favicon assets and adopted tagline **“Engineered HVAC & Indoor Air Quality Solutions”** across login, loading, metadata/manifest and weekly PDF cover (commit `92e0b51`, CI run `50211229041` green). Found `/manifest.webmanifest` was auth-redirected; made it public in `proxy.ts` (commit `67f36a6`, CI run `50212690214` green). Promoted verified preview to production `dpl_DoScTrGN3vgswVn6m59X7xpVVm5r` (live logo/tagline, assets 200, manifest 200 `application/manifest+json`, no console errors, sweep 200/302 except expected mailbox 503, no `.env` in source). Direct `vercel --prod` returned `Not authorized`; promotion worked. Release docs commit `a2c7195` CI run `50213585719` green; workflow-docs commit `883d68b` CI run `50214063348` green; layout-smoke/docs commit `0c3395d` CI run `50215478965` green. Read-only production dashboard/login/layout checks passed; `scripts/test-live-layout.ts` was updated for multi-class containers and client-hydrated `/leads` markup. Confirmed CI run `50016661569` on `43f4b5c` was green. Deployment workflow finding: Vercel project `productionBranch` is stale `master` (`0c812eb`) while GitHub default/active branch is `main`, so pushes to `main` only create Previews; kept production manual/gated and documented that switching Vercel's production branch to `main` should wait until migration gating is hardened. | Julius / OpenCode |
| 2026-12-17 | Phase 2 production rollout: Vercel auto-deployed `e84435d` (`dpl_GdbssU8jdU7itVoT2SfyPcNRa9jz`) before the DB migration → dashboard 500. On Julius's explicit “proceed” command, fixed forward without rollback: verified backup `coldprime-backup-9` (run `50008658415`, 25 tables, 723 rows) → `021_phase2_deal_spine.sql --strict --transactional` (52/52 statements) after guarding legacy camelCase `companyId`/`contactId` and `leads_*` index names → reconciliation OK (1 legacy lead, sum 0.00, 0 documents, 23 untouched table counts unchanged, 160 status definitions with 10 inquiry statuses across 2 branches) → live schema audit **29 models, 57/57 FKs, 97/97 indexes, 0 drift** → smoke 200/302 except Gmail mailbox (`MAILBOX_AUTH_FAILED`, invalid app password). Added production-shaped fixture/reconciler/transactional runner + CI `--transactional`; added IAQ branding (icons, manifest, loader, login, shell, reports) and dashboard/error/mailbox resilience. Follow-up commit `546b659`: CI run `50014350863` green; production deployed as `dpl_FgvP4kKqj4nSKjuisAEQnVcTX4Aw`, live sweep 200/302 except mailbox 503 `MAILBOX_AUTH_FAILED`, schema audit 29/57/97/0 drift, production assets 200 with no console errors; added `.vercelignore` and deleted two old CLI deployment snapshots that included local `.env` (rotate any credentials from local `.env` if the Vercel team scope is shared). Docs commit `43f4b5c`: CI run `50016661569` green. Original Coldprime IAQ logo supplied on 2026-12-17; generated web/icon assets from it and adopted tagline **“Engineered HVAC & Indoor Air Quality Solutions”**. | Julius / OpenCode |

---

## 7. Infrastructure decisions (I-10 resolved 2026-11-24)

| Topic | Decision | Implication / owner action |
|---|---|---|
| Hosting | **Stay on Vercel** for R1 | CI builds on ubuntu runners (removes the win32 local-build gap). Optional: custom domain in Phase 0. |
| Object storage | **Supabase Storage** (private buckets + signed URLs) | Owner: create bucket(s) `documents`, `drawings`, `attachments` in the Supabase project; service-role key stays server-side only. |
| Staging | **No external staging (C-14); CI Postgres 16 + non-mutating Vercel Preview** | CI (`ci.yml`) runs both jobs: `backup-smoke` and the main job, which rewinds the ephemeral Postgres 16 database to its pre-014 legacy shape (including legacy email tables and pre-022 columns), applies `014`–`020` strictly, seeds the synthetic legacy fixture, captures the Phase 2 baseline, applies `021` strictly transactionally with reconciliation verify, runs a strict second pass `014`–`021`, applies `022_salesforce_restructure.sql` and `023_reset_business_data.sql` strictly/transactionally with fixture verification (`32 assertions`) and a second idempotence pass, audits schema/columns/FKs/indexes (`28 models, 57/57 FKs, 97/97 indexes, 0 drift`), runs seed verification, restructure smoke, Phase 2 integration/Convert atomicity (`169 assertions`), typecheck, lint, unit tests and build. Vercel Preview is UI-only: it must never point at the production database or run migrations; currently it has no Preview env vars, so unauthenticated entry pages/assets/redirects are checked read-only and auth-dependent API routes return `MissingSecret` until Preview env is configured safely (never with production credentials). There is no staging Supabase project, staging Vercel project, or staging deploy. `docs/STAGING_SETUP.md` is dormant until C-14 is reopened. |
| Backups | **Encrypted 6-hourly logical dumps (C-19); PITR retired** | Supabase PITR is a paid add-on and is not enabled (C-19). `.github/workflows/backup.yml` dumps the `public` schema every 6 hours, restores it into a disposable PostgreSQL 17 service, derives the manifest from that restore, encrypts with AES-256-GCM under `BACKUP_PASSPHRASE`, verifies the encrypted artifact with a second restore, and uploads only encrypted files as 30-day private Actions artifacts. `backup-smoke` runs the same pipeline in CI without production credentials. RPO ≤ 6 hours; RTO ≤ 2 hours; quarterly manual drill plus one before every major migration. The 2026-12-15 manual dump/drill, local automated-pipeline proof, and production runs #2 (pre-`019`) and #3 (post-`019`) are recorded in `docs/RUNBOOK_BACKUP.md` §8. |
| Users | **11–30 at R1 go-live** | Build permission sets for the ~13 spec roles; paginated list views remain required but 50k-row benchmark is a safety margin, not a current volume. |
| Rate limiting | **DEFAULTED:** Postgres-backed fixed-window limiter (`RateLimit` table), no new vendor | Meets the shared-store requirement across serverless instances. Alternative if preferred: Upstash Redis / Vercel KV. Flag for confirmation. |

---

## 8. Document conflicts resolved (DOC-01)

| Conflict | Resolution (Phase 0) |
|---|---|
| Templates at `/api/emails/templates/` vs `/api/email-templates/` | Only `/api/emails/templates/` exists (GET/POST + `[id]`). `/email-templates` is a **UI page**, not an API path. No alias needed. |
| "No bulk sending" vs shipped `bulk-send` | Kept behind an **env flag**, off by default: `BULK_SEND_ENABLED=true` to enable. Route returns 403 and the /emails UI hides the tab when disabled. The platform replaces it with per-record sends from Phase 5. |
| `SEED_KEY` | Never implemented and **not used**. Seeding runs through local scripts only (`npm run seed`, `scripts/seed-*.ts`); no HTTP seed endpoint exists. Removed from design intent. |
| Login rate-limit ownership (10 / 15 min / IP) | Phase 0 moves the limiter to a shared Postgres store (see §7); policy values stay as implemented until Phase 1 permission work. |

---

## 9. Quotation engine — I-2 resolved (2026-12-05)

These are Julius's answers to the CEC0622 workbook questions and the Phase 3a rules that follow from them. The sanitized workbook evidence is in `docs/reference/QUOTATION_WORKBOOK_ANALYSIS.md`; full figures stay outside the repo.

### 9.1 Decision register (A–D)

| ID | Subject | Decision |
|---|---|---|
| **A1** | Rounding | Production is **centavo-per-line**, half away from zero (Excel `ROUND`, not banker's rounding). Round the unit price, then the line amount; sum rounded lines. Internal costs use the same order. VAT is computed **once on the net total** and rounded, never per line. `legacy-unrounded` mode exists only for CEC0622 workbook parity; it is not a production mode. Money is integer centavos or exact decimal, never binary floats. |
| **A2** | Quote numbering | `CEC` + 4 digits allocated by `DocumentSequence`; revisions `Rev n`. `CEC0622` fits the series. Next number is **CEC0758** (last issued CEC0757). The last number is a configurable Setup value; a new series may start at **CEC0000**. Active launch series is one shared `CEC` sequence; per-branch series remain configurable. |
| **A3** | Discount controls | `B24 Apply client discount` gates **both** the per-line equipment discount and `B25 Extra lump-sum discount`. With B24 = No the extra discount is also off (workbook `P3676` is inside the `IF`). Client discount applies to **equipment material only** — never labor or non-equipment materials. |
| **A4** | Linter | The 13 workbook `Checks` become `L-01`–`L-13` in sheet order. `L-06`, `L-07` and `L-13` are Excel capacity limits (1,700 lines, 2,200 display rows, 15 categories) and are **advisory/retired** in the CRM. `L-05` (qty 0 / no price) stays warning-only. `L-08`–`L-11` are blocking tie-outs. Spec rules become `L-14`–`L-18`. |
| **A5** | Procurement grouping | Group by **item-master ID**, not free-text description. The workbook currently groups by `description + unit`; the importer fuzzy-matches to the item master with human confirmation. Unmatched lines stay free-text and flagged. Phase 3b/4, not 3a. |
| **A6** | Fixtures and golden tests | Commit a synthetic ~40-line fixture covering every rule branch. Keep the real CEC0622 fixture private outside the repo and run `legacy-unrounded` parity there. CI runs synthetic golden tests only. No real centavo figures in committed docs. |
| **B1** | Costing scenarios | Costing scenarios are editable rows, not fixed formulas. |
| **B2** | Default costing scenario | Default is **with supporting documents**. Do **not** seed the without-supporting-docs scenario as built-in logic; if retained later, it is admin-only, clearly labelled, and never client-facing. |
| **B3** | Cost visibility | Costing is visible only with the **cost-view capability**; projection is server-side. Client DTOs never contain cost, margin or vendor-discount fields. |
| **B4** | 75% labor | Workbook `Costing!C20` and `D20` are `0.75`, labelled "Labor cost counted %", carried from the 2026-11-05 costing. Julius confirmed **75% is intentional** (2026-12-05). Seed **0.75 as an editable scenario default**, not fixed logic; changing it must not change client pricing. |
| **C1** | Engine contract | `priceQuote(lines, pricingProfile)` is a pure, versioned, deterministic function. No DB, Prisma, React or Next imports. Output includes `engineVersion` and a stable `profileHash`. |
| **C2** | Line data | Lines store inputs only. Client prices are computed; they are frozen only when the quote is issued (Phase 5). |
| **C3** | Settings layering | Org defaults live in Setup. Each quote snapshots them and may edit until issue. Changing defaults never reprices existing quotes. |
| **C4** | Line overrides | Line-level overrides are allowed for **material and labor markup only**, and are linter-flagged and hidden without the cost-view capability. Equipment discounts override at brand, vendor or quote level — not per line. Per-line equipment overrides, if ever needed, require a reason and a capability gate. |
| **C5** | Price book precedence | Vendor price-book net price overrides the equipment-type discount table; the type table is the fallback. Discount records are effective-dated. Brand/vendor overrides take precedence over the type table. |
| **C6** | BOQ import and costing UI | The importer accepts the current columns A–L unchanged; Excel grid paste must work. Costing becomes a live what-if side panel. |
| **C7** | Procurement / item master | Group by item-master ID (A5). Fuzzy-match with human confirmation; unmatched lines remain free-text and flagged. |
| **C8** | Linter source | The 13 workbook `Checks` are the first linter rule set; the one-to-one mapping is documented in §9.6. |
| **C9** | Golden tests | Synthetic ~40-line fixture in the repo covering every rule branch; real CEC0622 fixture private outside the repo; both `legacy-unrounded` and production per-line modes; property tests for arithmetic invariants. |
| **C10** | Terms and branch data | T&Cs 1–12 seed verbatim as a versioned Setup template and are snapshotted into each issued quote. PCAB/TIN/registration, bank details and signatories live in Setup per branch, never in the repo. |
| **D1** | Phase sequencing (C-12) | Phase 3a may start before Phase 2 **only** as a pure library. Phase 1a gate **MET (2026-12-16)**; Phase 1b is **CONDITIONALLY ACCEPTED** (C-17). Phase 3a may merge behind CI, but nothing deploys. Phase 2 started and rolled out to production on 2026-12-17 under Julius's instruction. Phase 4's Phase 1a dependency is satisfied but it has not started. |
| **D2** | Phase 0 evidence | Phase 0 **closed / confirmed on 2026-12-15**. CI is green on `main` (latest #44, `7fd1034`, both jobs including `backup-smoke`; #43 added branch-scope tests, 153/153 tests). Logical dump + local restore drill and local automated-pipeline proof passed. Under C-19 the encrypted backup pipeline replaced PITR: production run #2 (pre-`019`) and run #3 (post-`019`, `49594627873`) are green (`coldprime-backup-2`, 22 tables, 718 rows, restored locally; `coldprime-backup-3`, 22 tables, 719 rows, automatic restore check passed), passphrase escrow completed 2026-12-15, and the temporary local passphrase copy and old unencrypted manual dump were deleted. `019_repair_constraints.sql` was applied to production on 2026-12-15 (strict, 6/6 statements, 0 orphan rows pre-checked), bringing the live audit to **37/37 FKs, 66/66 indexes, 0 drift**. `UI_AUDIT.md` and `DATA_AUDIT.md` are signed off. Staging deploy is not required under C-14; production deployment still requires Julius's separate command under C-18. |
| **D3** | Golden-test gate change | C-13 is **accepted** (2026-12-05): private `legacy-unrounded` parity, synthetic CI goldens, documented production deviation. |
| **D4** | Quote-number source | Julius confirmed **CEC0758** as the next number and that the last number is configurable in Setup. One shared `CEC` sequence at launch; branch-specific prefixes remain an option in Setup. |
| **D5** | Phase 3a boundary | Phase 3a is the pure engine only. It excludes DB models/migrations, item master, price-book tables, importer UI, quotation builder, PDF, approvals, issue/send and `DocumentSequence` allocation. Those are Phase 3b/4/5 or Phase 1a. |

### 9.2 Arithmetic order (A1, accepted with corrections)

1. Store money as integer centavos or exact decimal. Never use binary floating point.
2. **Internal side:** round the unit internal material and unit internal labor to centavos; line internal material = `round(qty × rounded unit)`; line internal labor the same; line internal total = material + labor.
3. **Client side:** round the unit client material (SRP gross-up or category markup) and unit client labor; line client material = `round(qty × rounded unit)`; line client labor the same.
4. **Equipment discount:** `round(rounded line client material × client discount %)` on equipment lines only. Never on labor or non-equipment material.
5. Client line total before discount = client material + client labor.
6. Sum the rounded line amounts; do not round the sum again.
7. Extra lump-sum discount is included **only** when `Apply client discount = Yes`.
8. Net total = client total before discount − total discount.
9. VAT = `round(net total × VAT rate)`, computed **once** on the net total; VAT-inclusive = net + VAT.
10. `legacy-unrounded` mode skips intermediate rounding in steps 2–4 and rounds only at output. Test-only.
11. Rounding is half away from zero, matching Excel's `ROUND`.

The workbook validates the order: `Engine!Q5 = M5 × AB5` (client material × client discount), `Engine!P3676 = IF(Apply_Disc="Yes", -(SUM(Q)+Extra_Disc), 0)`, `Engine!P3678 = P3677 × VAT_Rate`. The workbook itself does not round lines; production adds per-line rounding and keeps legacy mode for parity.

### 9.3 Discount and VAT display (A3)

- `Apply client discount` gates the equipment discount and the extra lump-sum discount.
- The `LESS DISCOUNT` line prints only when non-zero; totals print when at least one line exists.
- VAT is stored as ex-VAT, VAT and VAT-inclusive amounts on every quote.
- PDF display mode per quote: **Exclusive (default), Inclusive, or Both**. The spec requires both amounts to be stored; the mode controls the headline.
- VAT rate is configurable (12% in the sample), never hard-coded.

### 9.4 Markups, equipment discounts and price book

- Default markups: **50% material / 60% labor**. `A. EQUIPMENT` uses **0% material / 60% labor**.
- Equipment discount pairs are current and effective-dated per equipment type: **VRV 60/40, SPLIT-RA 45/25, SPLIT-SA 40/20, WINDOW 30/20**.
- Optional brand/vendor override sits above the type table. Vendor price-book net price wins when present; otherwise the type table is the fallback.
- A missing equipment type falls back to the category material markup and raises a linter error.
- Org defaults are snapshotted per quote. Changing a default never reprices an existing quote.

### 9.5 Costing (B1–B4)

- Editable scenario rows; the default scenario is with-supporting-docs.
- Do not seed the without-docs scenario as built-in logic. Tax/BIR treatment is not automated.
- Costing is visible only with the cost-view capability; client projections exclude cost and margin.
- 75% labor-counted is seeded as an **editable** scenario value with provenance "CEC0622 Costing C20/D20, 11-5-26 costing". It is not a pricing rule.

### 9.6 Linter mapping (A4)

Julius's numbering assumption is confirmed: in `Checks` row order, checks 6, 7 and 13 are the three capacity checks.

| Rule | Workbook check | Meaning | CRM severity |
|---|---|---|---|
| L-01 | 1 | BOQ lines with any problem (roll-up) | Error roll-up |
| L-02 | 2 | Section/category not in list; missing description | Error |
| L-03 | 3 | Equipment type missing or not in list | Error |
| L-04 | 4 | Number entered as text | Error |
| L-05 | 5 | Qty 0 or no price | **Warning only** |
| L-06 | 6 | 1,700-line engine capacity | Advisory / retired |
| L-07 | 7 | 2,200 quotation display rows | Advisory / retired |
| L-08 | 8 | Internal quote items vs BOQ total | Blocking tie-out |
| L-09 | 9 | Client quote items vs BOQ total | Blocking tie-out |
| L-10 | 10 | Client subtotals vs items | Blocking tie-out |
| L-11 | 11 | Procurement vs BOQ material cost | Blocking tie-out (Phase 3b/4) |
| L-12 | 12 | Client price below internal cost | Error/warning |
| L-13 | 13 | 15 section/category entries | Advisory / retired |
| L-14 | spec | Unit mismatch | Error |
| L-15 | spec | Rate drift (stale markup/discount) | Error |
| L-16 | spec | Negative margin | Warning/error, threshold later |
| L-17 | spec | Expired price | Warning/error |
| L-18 | spec | Missing supplier/lead time | Warning |

The CRM has no Excel capacity limits. Keep at most a soft performance warning for very large quotes.

### 9.7 Numbering (A2, D4, I-11 resolved)

- Format: `CEC` + 4 digits, allocated by `DocumentSequence`; revisions use `Rev n`.
- Julius confirmed: continue the document-control series at **CEC0758** (last issued = **CEC0757**).
- The **last issued number is configurable in Setup**. A new series can start at **CEC0000** (first allocation `CEC0001`). An admin change must be permissioned, audited and cannot move below an already-issued number.
- Active launch series: **one shared `CEC` sequence** across Cebu and Manila; branch is recorded on the quote. Per-branch series remain configurable in Setup.
- Phase 3a accepts a quote number as input. Allocation integration is Phase 1a/3b.

### 9.8 Fixtures and tests (A6, C9, D3)

- Synthetic ~40-line fixture covers every rule branch; committed to the repo; runs in CI.
- Real CEC0622 fixture stays private outside the repo; `legacy-unrounded` parity run manually/staging; evidence recorded in the phase report.
- Both rounding modes tested; property tests cover centavo invariants and discount/VAT ordering.
- No skipped tests at a gate.

### 9.9 Settings, terms, overrides and permissions

- Settings are layered: org default → quote snapshot → line override (markup only).
- T&Cs 1–12 are seeded verbatim as a versioned Setup template and snapshotted into each issued quote.
- PCAB/TIN/registration, bank details and signatories are Setup data per branch, never repo content.
- Line overrides: material/labor markup only; linter-flagged; hidden without cost-view capability. Equipment discounts override at brand/vendor/quote level. Per-line equipment overrides, if ever needed, require a reason and a capability gate.
- Equipment vendor/client percentages, category markups, VAT rate/mode, discount switches, validity, payment/delivery terms, numbering, signatories and bank accounts are configurable, never hard-coded.
- Vendor seed lists are only a starting point; build bulk import with preview, confirmation, validity and duplicate detection.

### 9.10 Phase 3a scope and gate conditions (C-12, D1–D3)

**In scope:** pure library under `lib/pricing/`; contract/types/zod schemas; versioning and `profileHash`; money/rounding helpers; `priceQuote`; ordering/subtotals/amount in words; linter rule pack and mapping; synthetic fixture and golden/property tests; private CEC0622 parity harness; DTO/access projection; docs and Phase 3a report.

**Out of scope:** database models/migrations; item master; price-book tables; importer UI/grid paste; quotation builder; PDF; approvals; issue freeze/send; `DocumentSequence` allocation.

**Gate conditions:** Phase 3a may merge behind CI. Nothing deploys. Phase 2 does not start until Phase 0 is confirmed. Phase 4 stays blocked until Phase 1a passes. Phase 1a/1b gates are deferred, not waived. Full Phase 3 completion still needs I-1/I-6.

### 9.11 Open items from this resolution

1. ~~Confirm **CEC0757** is the highest issued quote across both branches and approve **CEC0758** as the start.~~ **RESOLVED 2026-12-05:** continue at **CEC0758**; last number configurable.
2. ~~Choose **one shared `CEC` sequence** or branch-specific prefixes.~~ **RESOLVED 2026-12-05:** one shared `CEC` series at launch; per-branch configurable later.
3. ~~Confirm whether the **75% labor-counted** scenario value is intentional.~~ **RESOLVED 2026-12-05:** intentional; kept as an editable scenario default.
4. ~~Confirm **C-13** (private legacy parity + synthetic CI goldens + documented production deviation).~~ **RESOLVED 2026-12-05:** accepted.
5. I-1: 1–2 more quotations including a revision, plus the issued client PDF.
6. I-3: PCAB/registration details per branch and the client PDF layout.
7. I-6: structured vendor price lists.
8. I-4: approval thresholds remain `UNCONFIRMED` and block Phase 5 only.

---

## 10. Phase gate status (updated 2026-12-21)

| Gate | Status | Evidence / gap |
|---|---|---|
| Phase 0 | **CLOSED / CONFIRMED (2026-12-15)** | Staging server/production bypassed by C-14. CI green on `main` (#44, `7fd1034`, both jobs; branch-scope tests added, 153/153 tests; `backup-smoke` green). Pre-migration dump restored into disposable local PostgreSQL 17.12 (22 tables, key counts, app smoke). C-19 pipeline live: production runs #2 (pre-`019`; `coldprime-backup-2`, 22 tables, 718 rows, restored locally) and #3 (post-`019`; `coldprime-backup-3`, 22 tables, 719 rows, automatic restore check passed) green; passphrase escrow complete 2026-12-15; temporary copies and old unencrypted dump deleted. `019_repair_constraints.sql` applied to production on 2026-12-15 (strict, 6/6 statements, 0 orphan rows pre-checked); live schema audit **37/37 FKs, 66/66 indexes, 0 drift**. `UI_AUDIT.md` and `DATA_AUDIT.md` signed off. No production app deploy performed; C-18 remains with Julius. |
| Phase 1a | **MET (2026-12-16), PRODUCTION LIVE (2026-12-17)** | Remediation delivered in `cb5a10a`: stackable permission sets (`020_permission_sets.sql`), server-resolved capability union (`lib/access-server.ts`), capability-driven apps/tabs/quick-create + page guards, method-level `ROUTE_ACCESS_MATRIX` enforced on every API handler, FLS egress preserved, transitional `opportunity` adapter + Opportunity list/record pages + Contact record page, `tests/access/` route-matrix/handler/visibility coverage. Local gate: typecheck, lint (0 errors), 185/185 tests, `prisma validate`, 20 sequential migrations, build. CI run **49727156391** on `cb5a10a` green: both jobs, migration rehearsal rewound 7 tables and applied `014`–`020` strictly twice, schema audit 0 drift, build, `backup-smoke`. On 2026-12-17: production backup `coldprime-backup-7` (run `49976353309`), migration `020` applied strict (6/6), live schema audit **25 models, 40/40 FKs, 69/69 indexes, 0 drift**, production deploy `dpl_8GLQ38kb9VBAaGTobPAaAJ6SkBS9` aliased to `coldprime-crm.vercel.app`, smoke and read-only UI acceptance passed. Report: `docs/PHASE_REPORTS/phase-1a.md`. |
| Phase 1b | **CONDITIONALLY ACCEPTED (C-17)** | `<ListView>`/Kanban/saved views, column picker, CSV export, ActivityFeed, picklists and custom-field design exist. Deferred: 50k virtualization/p95/custom-field filter, inline edit, custom fields, semantic stages, full E2E, Feed @mentions/approvals. Remaining non-deferred: CI green, integrity fixes, manual acceptance checklist. Report: `docs/PHASE_REPORTS/phase-1b.md` (status to be corrected). |
| Phase 2 | **MET ON LOCAL/CI REHEARSAL (2026-12-17); PRODUCTION LIVE AFTER FIX-FORWARD MIGRATION (2026-12-17)** | S1–S5, S7, S8, S9, S11, S13 + physical `Lead` → `Opportunity` rename (`021_phase2_deal_spine.sql`, C-1/C-16), true `Lead` inquiry table, atomic Convert, relationships/contact roles, bid tracker, competitors, activities, outbox consumers, semantic statuses. Exit evidence: migration reconcile `--capture`/`--verify` on production-shaped synthetic rehearsal (7 legacy leads, sum `391001.50`, 4 documents, 23 untouched table counts, status mapping and seeded inquiry statuses; idempotence pass verified again), schema audit 29 models / 57 FKs / 97 indexes / 0 drift, Convert atomicity tested with injected failure after every step (`169 assertions passed`), no hard-coded Won/Lost checks (`tests/phase2-status-semantics.test.ts`). Rollback note `docs/ROLLBACK_PHASE_2.md`; report `docs/PHASE_REPORTS/phase-2.md`. CI run **50004234775** on `ac37ad4` green (both jobs, fixture/capture/reconcile before and after idempotence pass, schema audit 0 drift, seed, integration 169 assertions, typecheck, lint, 248/248 tests, build, backup-smoke). Production rollout (2026-12-17, on Julius's explicit “proceed” command): verified backup `coldprime-backup-9` (run `50008658415`, 25 tables, 723 rows), `021` applied `--strict --transactional` (52/52), reconciliation OK (1 legacy lead, amount 0.00, documents 0, 23 untouched table counts unchanged, status definitions 160 with 10 inquiry statuses across 2 branches), live schema audit 29 models / 57/57 FKs / 97/97 indexes / 0 drift, post-migration smoke 200/302 except Gmail mailbox (`MAILBOX_AUTH_FAILED` — invalid app password). Report `docs/PHASE_REPORTS/phase-2.md`; rollback note `docs/ROLLBACK_PHASE_2.md`. |
| Release A/B (email removal + Salesforce restructure) | **PRODUCTION LIVE AND VERIFIED (2026-12-19)** | Commit `c63a165` (deployed from docs commit `bc9f903`): removed email subsystem; first-class Accreditation; Account-style Company record, `/leads/[id]`, `/projects/[id]`; redirects; schema migrations `022_salesforce_restructure.sql` + `023_reset_business_data.sql`; reference-only seed; CI migration rehearsal rewritten. Local/CI gates green (29 files / 228 tests, lint 0 errors, 58-page build; schema audit 28 models/57 FKs/97 indexes/0 drift; restructure 32 assertions; Phase 2 169 assertions); CI runs **50449111052** (`c63a165`) and **50449962148** (`bc9f903`) green; non-mutating Preview `dpl_GULQaBLZ8PMGdi2XczhpTkZEcm6s` verified. **Production rollout (2026-12-19, on Julius's explicit C-18 permission):** fresh verified encrypted backup `coldprime-backup-17` (run `50450324122`, artifact `17293459804`, 29 tables, 757 rows) → preflight confirmed 29-table pre-022 shape and baseline rows → `022` `--strict --transactional` **22/22** → intermediate schema audit **28 models, 57/57 FKs, 97/97 indexes, 0 drift**, email tables/legacy columns removed, `accreditations` created, preserved counts unchanged → `023` `--strict --transactional` **19/19** (one pre-connect TLS retry after read-only check confirmed no writes) → post-reset schema audit **28/57/97/0 drift**, all approved delete-list tables zero, preserved counts unchanged (branches 2, users 3, permission sets 0, status definitions 160, document sequences 1, saved views 0, audit logs 255) → production deployment `dpl_5G5ZAv9Zdmse9P2626HmESo4Eth1` (commit `bc9f903`, alias `coldprime-crm.vercel.app`, READY `2026-12-19T05:45:23Z`) → production smoke green: dashboard/restructure/sweep/layout scripts, APIs/pages 200 with no 5xx, redirects 308, protected paths 307 to `/login`, assets/manifest/csrf 200; no production error logs on the active deployment. Report: `docs/PHASE_REPORTS/release-restructure.md`; backup evidence: `docs/RUNBOOK_BACKUP.md` §8. |
| Phase 3a | **BUILT (pure library), CI GREEN** | `lib/pricing/` + 40-line synthetic fixture + 32 tests. CI run **47481866763** (run #21) on `5c1a496` green. C-13 accepted; 75% labor confirmed. No deploy, no DB/UI. Report: `docs/PHASE_REPORTS/phase-3a.md`. |
| Phase 3b + Phase 4 + Sales Lifecycle (`024`–`027`) | **PRODUCTION LIVE AND VERIFIED (2026-12-21 / 2026-12-27)** | Shared `MoneyInput`/`IntegerInput` + centavo fix; `<BootSplash />` + portal `<Modal>` + page fade; `Notification` table (`024`) + APIs + bell/sound/toast; Opportunity Financial Summary + quote-linked lock; Item Master & Price Book (`025`); Commercial Quotation Builder (`026`) + `DocumentSequence` `quote:CEC` + issuance linter gate/auto-freeze + revisions/diff + option groups + clone/template + BOQ Excel round-trip + 700-line perf gate + FLS projections; Sales lifecycle automation & ClickUp-style Quotation/Task/Opportunity-Owner assignment (`027`). Rollout verified (`f8a40a3` / `d955d4f`): backups `50725645650` & `52127818180`, strict additive migrations `024` (6/6), `025` (8/8), `026` (17/17), `027` (25/25), live audit **35 models, 79/79 FKs, 124/124 indexes, 0 drift**, CI & live sweep clean. Report: `docs/PHASE_REPORTS/phase-4.md`. |
| Phase 5 | **PRODUCTION LIVE & VERIFIED (2026-12-28)** | `028_phase5_setup_pdf_approvals.sql` (`14/14`), `/admin/company-setup` (blank PCAB/TIN/SEC & T&Cs + editable branch/approval numbers), client proposal PDF (`ClientQuoteDTO`), Customer PO & ApprovalRequests. Report: `docs/PHASE_REPORTS/phase-5.md`. |
| Phase 6 | **PRODUCTION LIVE & VERIFIED (2026-12-28)** | `029_phase6_billing_collections.sql` (`29/29`), `/projects/billing` (milestones, invoices `inv:SI`, collections, BIR 2307 CWT, B8 EIS toggle default OFF, I-7 XLSX/CSV accounting export). Report: `docs/PHASE_REPORTS/phase-6.md`. |
| Phases 7–13 (R2–R4) | **PRODUCTION LIVE & VERIFIED (2026-12-28)** | Migrations `030` (`25/25`), `031` (`33/33`), `032` (`20/20`) applied strict/transactional; **56 models, 136/136 FKs, 194/194 indexes, 0 drift**. Promoted `dpl_HASupVPFyLvi5PHXNudkpJ95U3DS` (`9b0a8ec`) to `Cg42XGyg1Fap9BWYxyRb5rVbUdFN`. Report: `docs/PHASE_REPORTS/phases-7-13.md`. |

