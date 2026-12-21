# Phase 4 Report — Bundled CRM Polish, Notifications, Financial Summary, Item Master, Price Book & Quotation Builder

**Date:** 2026-12-21  
**Status:** Production live & verified (`f8a40a3`, deploy `P9q6DyEV3a1i6VUqAB3poHEZLgvU` on `https://coldprime-crm.vercel.app`)  
**Additive migrations:** `024_notifications_and_financial_summary.sql`, `025_phase3b_item_master_pricebook.sql`, `026_phase4_quotations.sql`

---

## 1. Scope Delivered

### 1.1 Shared `MoneyInput` & `IntegerInput` + Centavo Formatting
- Added `lib/format-number.ts`, `components/ui/number-inputs.tsx` (`MoneyInput`, `IntegerInput`), and unit tests in `lib/format-number.test.ts` (parsing, paste sanitization, blank/decimal normalization, comma grouping).
- Replaced all 15 `type="number"` inputs across Opportunities, Leads, Activities, Statuses, Sequences, Products, and Vendor Materials with `type="text"` + `inputMode="decimal"` / `"numeric"`.
- Updated `fmtMoney` across Opportunities, Companies, Contacts, and Dashboard to preserve 2 centavo decimal places consistently.

### 1.2 Branded Boot Splash & Transitions
- Added `<BootSplash />` in `components/brand/boot-splash.tsx` with inline pre-hydration CSS, preloaded `/brand/coldprime-logo.png`, minimum display duration to prevent flicker, fade-out, safety timeout, `prefers-reduced-motion` support, `<noscript>` fallback, and DOM removal after fade.
- Wrapped app content in `AppShell` with route transition `.page-fade-in` (`app/globals.css`).

### 1.3 Notifications Center & Local Alert Chime
- Added `Notification` model (`024_notifications_and_financial_summary.sql`) with branch, recipient, severity, record link, due date, read timestamp, and `(recipientId, dedupeKey)` uniqueness.
- Wired record-update notifications (excluding actor) across Opportunities, Outcomes, Accreditations, Activities, Projects, and Lead Conversion (`lib/notifications.ts`), plus scheduled deadline sweeps in `app/api/cron/outbox/route.ts` and `GET /api/notifications` (Manila timezone formatting).
- Added API routes `GET /api/notifications`, `POST /api/notifications/[id]/read`, and `POST /api/notifications/read-all`.
- Updated `AppShell` bell UI: unread badge, opening panel preserves unread count, clicking a notification marks only that item read and navigates, "Mark all as read" clears unread count, new-arrival toast + Web Audio chime (`lib/sound.ts`) with persistent mute toggle and first-interaction audio unlock.
- Enforced server-side FLS on notification bodies (no COGS/margin leakage).

### 1.4 Opportunity Financial Summary & Quote-Linked Lock
- Added nullable `manualCogs`, `manualTax`, and `manualDiscount` columns on `Opportunity` (`024`).
- Implemented decimal-safe VAT-inclusive arithmetic (`Gross Profit = Amount - Tax - COGS`, `Margin % = Gross Profit / (Amount - Tax)`) in `lib/opportunities/financials.ts` with unit tests in `lib/opportunities/financials.test.ts`.
- Projected `cogs`, `grossProfit`, and `marginPct` server-side using `cost.view` / `margin.view`.
- Derived summary automatically from the linked quotation's current revision (`lib/opportunities/quote-link.ts`) and enforced `409 QUOTE_LOCKED` on manual financial overwrites while linked (`app/api/opportunities/[id]/route.ts`).

### 1.5 Phase 3b: Item Master & Multi-Vendor Price Book
- Added `ItemMaster` and `PriceBookEntry` tables (`025_phase3b_item_master_pricebook.sql`).
- Added APIs `/api/item-master`, `/api/item-master/[id]`, `/api/price-book`, `/api/price-book/[id]` enforced via `ROUTE_ACCESS_MATRIX` (`/api/price-book*` requires `cost.view`; `/api/item-master*` strips default costs unless `cost.view`).
- Added UI pages `/item-master` and `/price-book` using `<ListView>`, `MoneyInput`, `IntegerInput`, and FLS-gated controls.

### 1.6 Phase 4: Commercial Quotation Builder
- Added `Quotation`, `QuotationRevision`, `QuotationOptionGroup`, and `QuotationLine` tables (`026_phase4_quotations.sql`).
- Integrated `allocateDocumentNumber("quote:CEC", tx)` cleanly for `CEC0758+` numbering and connected Phase 3a pricing engine (`lib/pricing/engine.ts` + `lib/pricing/linter.ts`) via `lib/quotations/defaults.ts` and `lib/quotations/project.ts`.
- Added APIs:
  - `/api/quotations` (`GET`, `POST` including template cloning + Opportunity owner notification)
  - `/api/quotations/[id]` (`GET`, `PUT`, `DELETE` with revision switching & comparison diff)
  - `/api/quotations/[id]/revisions` (`POST` for `save`, `new_revision`, and linter-gated `freeze`)
  - `/api/quotations/[id]/import-boq` (`POST` Excel `.xlsx` / JSON BOQ import with FLS cost protection)
  - `/api/quotations/[id]/export-boq` (`GET` Excel `.xlsx` export respecting `cost.view`)
- Added UI pages `/quotations` and `/quotations/[id]` (Builder with BOQ grid, Item Master picker, Option Groups toggles, Pricing Profile switches, Linter panel, Revision Diff viewer, Clone/Template, Freeze, and Excel import/export).

---

## 2. Exit-Gate Verification
- **Unit & access tests:** `lib/format-number.test.ts`, `lib/notifications.test.ts`, `lib/opportunities/financials.test.ts`, `lib/quotations/diff.test.ts`, `lib/quotations/boq-excel.test.ts` (includes BOQ Excel round-trip + 700-line pricing performance gate `< 1500ms`), `lib/quotations/project.test.ts` (FLS stripping), `tests/access/route-matrix.test.ts`, `tests/access/handlers.test.ts`, `tests/access/visibility.test.ts`.
- **Database migrations:** Sequential files verified (`001`–`026`, `node scripts/check-migrations.mjs`); CI workflow (`.github/workflows/ci.yml`) passed on `7ac61e0` (`50723093921`) and `f8a40a3` (`50725609461`), rehearsing `024`–`026` strictly against ephemeral PostgreSQL 16 and auditing `35` models via `scripts/db-schema-audit.ts`.

---

## 3. Production Rollout Record (2026-12-21)
1. **Encrypted pre-migration backup:** `Backup` workflow run `50725645650` passed (`1m44s`, restore verification passed and artifact uploaded).
2. **Additive SQL migrations applied strictly & transactionally to live Supabase:**
   - `024_notifications_and_financial_summary.sql`: `6/6` statements applied.
   - `025_phase3b_item_master_pricebook.sql`: `8/8` statements applied.
   - `026_phase4_quotations.sql`: `17/17` statements applied.
3. **Live verification:**
   - `db-schema-audit.ts`: `35` models parsed, `75/75` foreign keys matched, `120/120` indexes matched, `0` drift.
   - `quote:CEC` sequence confirmed present (`lastNumber: 757` → next `CEC0758`).
4. **Deployment & smoke checks:**
   - Promoted verified `f8a40a3` build (`dpl_AcPF96Ft327uBoVPgubAW4v5SNHj` → `P9q6DyEV3a1i6VUqAB3poHEZLgvU`) to `https://coldprime-crm.vercel.app`.
   - Read-only production route checks returned `200` on `/login`, `/manifest.webmanifest`, and `/brand/coldprime-logo.png`, and `307` auth redirects on `/quotations`, `/item-master`, `/price-book`, `/api/quotations`, `/api/notifications`, and `/api/opportunities`.
