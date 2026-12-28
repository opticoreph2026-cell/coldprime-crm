# PHASE REPORT — Phase 5: Setup Branch Identity, Terms, Client Proposal PDF & Approvals

**Date:** 2026-12-28  
**Status:** Built & CI/Typecheck/Test Verified (`028_phase5_setup_pdf_approvals.sql`)

## Scope Delivered
- **Database (`prisma/migrations/028_phase5_setup_pdf_approvals.sql`):**
  - Added `BranchProfile` (`branch_profiles`) for letterhead details, blankable registrations (`vatTin`, `pcabLicense`, `secReg`), bank remittance, authorized signatory, versioned Terms & Conditions clauses (`termsItems`), and commercial approval thresholds (`discountApprovalEnabled` defaulted to `false` until confirmed/enabled in Setup, with `2500` bps max discount, `1500` bps min margin, and `500000` PHP PO threshold).
  - Added `ApprovalRequest` (`approval_requests`) tracking pending/approved/rejected exception approvals with metrics and manager notifications.
  - Added `customerPoNumber`, `customerPoDate`, `customerPoNotes`, `approvedAt`, `approvedById` on `Quotation` and `termsSnapshot` on `QuotationRevision`.
- **APIs & Services:**
  - `GET/PUT /api/admin/branch-profile`, `GET/POST /api/approvals`, `PUT /api/approvals/[id]`, `GET /api/quotations/[id]/pdf` — all registered in `ROUTE_ACCESS_MATRIX` (`lib/access.ts`) and enforced by `requireRouteAccess`.
  - Pure PDF renderer (`lib/quotations/pdf.ts`) consuming `projectClientQuote` (`ClientQuoteDTO`) exclusively so no internal cost, margin, or vendor discount ever reaches client PDFs.
  - Approval policy evaluator (`lib/quotations/approvals.ts`) gating quotation `ISSUED` transitions when `discountApprovalEnabled` is switched on in Setup, plus automatic snapshotting of `termsSnapshot` on Freeze/Issue.
- **UI:**
  - `/admin/company-setup` (`Company & Approvals` Setup tab) with blank PCAB/VAT TIN/SEC/Terms fields, threshold settings, and Pending Approval Queue.
  - `/quotations/[id]` Client PDF download button, Customer PO modal, and inline Request Approval / Approve / Reject workflow.
