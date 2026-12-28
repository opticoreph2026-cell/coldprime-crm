# PHASE REPORT — Phase 6: Billing, Collections & Tax Compliance (Release 1 Closeout)

**Date:** 2026-12-28  
**Status:** Built & Verified (`029_phase6_billing_collections.sql`)

## Scope Delivered
- **Database (`prisma/migrations/029_phase6_billing_collections.sql`):**
  - Added `BillingMilestone` (`billing_milestones`), `Invoice` (`invoices`), `CollectionReceipt` (`collection_receipts`), and `WithholdingTaxRecord` (`withholding_tax_records` for BIR Form 2307 CWT).
  - Added `eInvoicingEnabled` and `withholdingAgentEnabled` branch flags on `BranchProfile` (both defaulted `false` per C-5 / I-8) and seeded `inv:SI` `DocumentSequence` (`SI00001+`).
- **APIs & Calculations:**
  - `lib/billing/calculations.ts` (`computeInvoiceTaxSplit`, `deriveInvoiceCollectionStatus`) handling 12% VAT-inclusive/exclusive splits and combining cash receipts + BIR Form 2307 CWT credits into `PARTIALLY_PAID` / `PAID` status transitions.
  - `/api/billing/milestones`, `/api/billing/milestones/[id]`, `/api/billing/invoices`, `/api/billing/invoices/[id]`, `/api/billing/collections`, `/api/billing/withholding`, `/api/billing/withholding/[id]`, `/api/billing/export` (`.xlsx` and `.csv` I-7 accounting ledger export).
- **UI:**
  - Live `/projects/billing` module inside Projects (`C-11`) replacing the planned placeholder, linked directly from each Project record page (`/projects/[id]`).
