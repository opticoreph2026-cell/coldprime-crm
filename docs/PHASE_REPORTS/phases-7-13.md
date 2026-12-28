# PHASE REPORTS — Releases R2, R3 & R4 (Phases 7–13)

**Date:** 2026-12-28  
**Status:** Built & Verified (`030`, `031`, `032` sequential migrations)

## Release 2 (Phases 7 & 8 — Design & Purchasing)
- **Migration:** `prisma/migrations/030_release2_design_purchasing.sql` (adds `design_requests`, `design_schedule_items`, `purchase_orders`, `purchase_order_lines`, sequences `design:DES` and `po:PO`).
- **Phase 7 Design Engineering:** `/design/drawings` & `/design/costing` with `GET/POST /api/design-requests`, `GET/PUT/DELETE /api/design-requests/[id]`, and `POST /api/design-requests/[id]/to-quotation` generating draft Commercial Quotations from equipment schedules (`cost.view` capability gating on `/design/costing` and cost fields).
- **Phase 8 Purchasing & POs:** `/purchasing/purchase-orders` with `/api/purchase-orders` & `/api/purchase-orders/[id]` enforcing `BranchProfile.poApprovalThreshold` approval gates, L-11 Procurement-vs-BOQ internal cost tie-out warnings, and partial/full Goods Receiving.

## Release 3 (Phases 9 & 10 — Operations & Project Delivery Schedule)
- **Migration:** `prisma/migrations/031_release3_operations_schedule.sql` (adds `warehouses`, `inventory_items`, `stock_movements`, `crew_assignments`, `service_tickets`, `project_tasks`, and `srv:SRV` sequence).
- **Phase 9 Operations:** Live `/operations/warehouses`, `/operations/inventory`, `/operations/crews`, and `/operations/service` replacing all planned placeholders; `lib/reports/weekly.ts` wired to live `ServiceTicket` metrics (`serviceTicketsOpened` / `serviceTicketsResolved`).
- **Phase 10 Project Delivery Schedule:** `/projects/schedule` WBS phase schedule and progress tracker linked directly from each Project record page (`/projects/[id]`).

## Release 4 (Phases 11, 12 & 13 — Automations, Builders & Quotas)
- **Migration:** `prisma/migrations/032_release4_intelligence_targets.sql` (adds `workflow_rules`, `custom_field_definitions`, `custom_field_values`, `custom_reports`, `sales_targets`).
- **Phase 11 Workflow Automations:** `/admin/automations` & `/api/workflows`.
- **Phase 12 Custom Fields & Report Builder:** `/admin/custom-fields` & `/api/custom-fields`; `/reports/builder` & `/api/reports/custom` with live grouped previews and Recharts bar visualizations.
- **Phase 13 Sales Targets & Quotas:** `/admin/targets` & `/api/targets` tracking Won Opportunity attainment against branch and representative quotas.
