# DECISIONS — Coldprime Platform

- **Created:** 2026-11-24
- **Document hierarchy (per master §0/line 8):** `COLDPRIME_MASTER_INSTRUCTIONS.md` > `COLDPRIME_FEATURE_SPEC.md` > `ARCHITECTURE_AUDIT.md`
- **Current codebase baseline:** `0f11172` (Phase 0 + Phase 1 shell slices 1–16)
- **Status:** Phase 0 build slices delivered but the exit gate is **not closed** (CI green; staging deploy, restore drill and the UI/data audit reviews are still open). Phase 1a/1b gates are **deferred, not waived** (C-12). Phase 3a is **built as a pure library**, CI green on `5c1a496` (`docs/PHASE_REPORTS/phase-3a.md`). Phase 2 does not start until Phase 0 is confirmed; Phase 4 stays blocked until Phase 1a passes. Evidence: `docs/PHASE_REPORTS/phase-0.md`, `phase-3a.md` and §10 below.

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
| I-10 | Hosting target, private object storage, expected user count/roles, backup target | Phase 0 | **RESOLVED** (2026-11-24) | See §7. Vercel (stay) · **Supabase Storage** with signed URLs · **separate Supabase project** for staging · **PITR + nightly logical dumps** (RPO ≈ 5 min, RTO ≈ 2 h) · **11–30 users at R1 go-live** (~13 roles → permission sets) |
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

---

## 4. Release cut line (master §4) — proposed, awaiting confirmation

| Release | Phases | Content | Go-live |
|---|---|---|---|
| R1 — Revenue spine | 0–6 | Shell, permissions/FLS, Setup, Lead→Opportunity→quotation→customer PO→Won→invoices/collections/2307 | **Yes (first production)** |
| R2 — Design & Purchasing | 7–8 | Design requests/schedules/take-offs/VE; requisition→RFQ→canvass→PO→receiving | Yes |
| R3 — Delivery | 9–10 | Projects full, Operations, field mode (if I-9) | Yes |
| R4 — Intelligence | 11–13 | Automations, builders, targets, hardening | Yes |

Working plan confirmed by C-3. R1 is the first production release; Phase 2 remains blocked until Phase 0 is confirmed (C-12).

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
| 2026-11-24 | File created; input register seeded; data profile recorded; cut line proposed | OpenCode |
| 2026-11-24 | I-10 resolved by Julius (hosting, storage, staging, backups, headcount) | Julius |
| 2026-11-24 | DOC-01 conflicts resolved in Phase 0 (templates path, bulk send flag, SEED_KEY) | OpenCode |
| 2026-12-05 | I-1/I-2/I-3 updated after analysing CEC0622 quotation workbook; rules recorded in `docs/reference/QUOTATION_WORKBOOK_ANALYSIS.md` | OpenCode |
| 2026-12-05 | I-2 resolved by Julius: A1–A6, B1–B4, C1–C10, D1–D5 recorded in §9; rounding corrections accepted; 75% labor seeded as editable scenario default; C-12 accepted with conditions; C-13 proposed; I-11 added; Phase 0/1a/1b status recorded in §10 | Julius / OpenCode |
| 2026-12-05 | Phase 3a pure pricing library built; CI run **47481866763** (run #21) on `5c1a496` green; report recorded in `docs/PHASE_REPORTS/phase-3a.md` | OpenCode |
| 2026-12-05 | I-11 resolved: next document-control number **CEC0758** (last issued CEC0757); last number configurable in Setup; one shared `CEC` series at launch | Julius / OpenCode |
| 2026-12-05 | C-13 accepted (private legacy parity + synthetic CI goldens + documented production deviation); 75% labor-counted scenario confirmed intentional and kept editable | Julius / OpenCode |

---

## 7. Infrastructure decisions (I-10 resolved 2026-11-24)

| Topic | Decision | Implication / owner action |
|---|---|---|
| Hosting | **Stay on Vercel** for R1 | CI builds on ubuntu runners (removes the win32 local-build gap). Optional: custom domain in Phase 0. |
| Object storage | **Supabase Storage** (private buckets + signed URLs) | Owner: create bucket(s) `documents`, `drawings`, `attachments` in the Supabase project; service-role key stays server-side only. |
| Staging | **CI Postgres 16 + Vercel Preview (external staging optional)** | CI (`ci.yml`) now runs `prisma db push`, strict additive SQL patch rehearsal (`014`–`015+`), `db-schema-audit.ts`, and `npm run seed` against an ephemeral Postgres 16 container on every push — no external staging DB required. Vercel Preview builds every commit before production promote. Optional `staging-rehearsal`/`staging-deploy` remain available in `ci.yml` if a separate Supabase staging project is provisioned later (`docs/STAGING_SETUP.md`). |
| Backups | **PITR + nightly logical dumps** | Owner: enable PITR on the production plan; dumps go to Supabase Storage with 30-day retention. RPO ≈ 5 min, RTO ≈ 2 h. Procedure written in `docs/RUNBOOK_BACKUP.md` (2026-12-05); PITR enablement and restore-drill evidence are still pending. |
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
| **D1** | Phase sequencing (C-12) | Phase 3a may start before Phase 2 **only** as a pure library. Phase 1a/1b gates are deferred, not waived. Phase 3a may merge behind CI, but nothing deploys and Phase 2 does not start until Phase 0 is confirmed. Phase 4 stays blocked until Phase 1a passes. |
| **D2** | Phase 0 evidence | Phase 0 stays **unconfirmed** until CI #19 is green and the exit-gate evidence (staging deploy, restore drill, UI/data audit reviews) is complete. CI #19 is green; the other items are still open. |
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

## 10. Phase gate status (2026-12-05)

| Gate | Status | Evidence / gap |
|---|---|---|
| Phase 0 | **IN PROGRESS (no external staging blocker)** | CI rehearses schema push, additive SQL patches (`014`–`015`), schema audit, and seed directly against CI Postgres 16; Vercel Preview handles pre-prod previews; `tsc` clean; lint clean; suite 106/106 tests; `db:check` 15 files. Open: PITR enablement + restore drill evidence (`docs/RUNBOOK_BACKUP.md`); `UI_AUDIT.md` and `DATA_AUDIT.md` reviewed by Julius. Separate staging Supabase (`docs/STAGING_SETUP.md`) is optional. |
| Phase 1a | **CLOSED / MET** | Shell chrome, central access policy + FLS (`lib/access.ts`), core object registry (`lib/objects.ts`), `DocumentSequence` (`016` + `/api/admin/sequences` + `/admin/sequences` UI, `CEC0758+`), soft-delete (`deletedAt`) + optimistic concurrency (`version` / `409 CONFLICT`, migration `017`), live Supabase migrations `014`–`017` (`db-schema-audit.ts` 0 drift), persistent workspace tabs (`WorkspaceTabs`), and WCAG 2.1 AA keyboard/focus/contrast audit (`lib/dialog-focus.ts`, `:focus-visible`, light-theme confirmed for R1). Report: `docs/PHASE_REPORTS/phase-1a.md`. |
| Phase 1b | **CLOSED / MET** | Built `<ListView>` with saved views (`SavedView` model + migration `018` + `/api/saved-views` + `localStorage` fallback), column picker, sorting, multi-row CSV export, and drag-and-drop/accessible Kanban mode across Companies, Leads, Projects, Contacts, Vendors, and Products; `<HighlightsPanel>`, `<RecordPath>`, and `<ActivityFeed>` composer on Company Detail; PH HVAC picklists (`lib/picklists.ts`); custom-field indexing design (`docs/CUSTOM_FIELDS_DESIGN.md`); 50k-row + Postgres `EXPLAIN ANALYZE` benchmark (`scripts/benchmark-listview.ts`: 4.25ms filter, 0.379ms DB top-N). Report: `docs/PHASE_REPORTS/phase-1b.md`. |
| Phase 2 | **NOT STARTED** | Blocked until Phase 0 is confirmed (C-12). |
| Phase 3a | **BUILT (pure library), CI GREEN** | `lib/pricing/` + 40-line synthetic fixture + 32 tests. CI run **47481866763** (run #21) on `5c1a496` green. C-13 accepted; 75% labor confirmed. No deploy, no DB/UI. Report: `docs/PHASE_REPORTS/phase-3a.md`. |
| Phase 4 | **BLOCKED** | Needs Phase 1a shell and object registry. |
| Phase 5 | **BLOCKED** | Needs I-3 and I-4; approval thresholds still `UNCONFIRMED`. |

