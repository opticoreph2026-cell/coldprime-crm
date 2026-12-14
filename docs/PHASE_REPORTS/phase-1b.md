# PHASE REPORT — Phase 1b: Full ListView, Record Experience & PH Picklists

Release: R1 (Revenue spine) · Cut line: Phases 0–6
Status: **CONDITIONALLY ACCEPTED (2026-12-15, C-17).** Delivered: ListView/Kanban, saved views, column picker, CSV export, ActivityFeed, picklists, custom-field design. Deferred with targets: 50k virtualization/p95/custom-field filter, inline edit, custom fields, semantic stages (Phase 2 task 0), full E2E, Feed @mentions/approvals. Not deferred: CI green, integrity fixes, manual acceptance checklist.
Created: 2026-12-14 · Updated: 2026-12-15

## Delivered

| Area | Files | Notes |
|---|---|---|
| ListView state, Kanban & CSV engine | `lib/list-view.ts`, `lib/list-view.test.ts` | Deterministic sorting (`sortRowsBy`), locked-column resolution (`resolveVisibleColumnKeys`), `groupRowsByStage`, RFC-4180 `exportRowsToCsv`, built-in + custom view merging, `localStorage` cache |
| DB-backed `SavedView` API & sync | `prisma/schema.prisma`, `prisma/migrations/018_saved_views.sql`, `lib/validations/saved-view.ts`, `app/api/saved-views/route.ts`, `app/api/saved-views/[id]/route.ts`, `components/crm/list-view.tsx` | Cross-device personal & branch-shared list views with Zod validation, ownership/admin checks, audit logging (`saved_view`), live Supabase table applied (`saved_views` exists, 0 rows), graceful `localStorage` offline cache. The extended 2026-12-15 schema audit parses 22 models with 6 known FK/index drifts tracked under `019_repair_constraints.sql`; no "0 drift" claim is made. |
| Core object list rollouts | `app/(app)/companies/page.tsx`, `leads/page.tsx`, `projects/page.tsx`, `contacts/page.tsx`, `vendors/page.tsx`, `products/page.tsx` | `<ListView>` enabled on Companies, Leads (+ Pipeline Kanban), Projects (+ Delivery Kanban), Contacts, Vendors, and Products, with built-in saved views, column picker, sorting, and CSV export bulk actions |
| Record chrome & `<ActivityFeed>` | `components/crm/highlights-panel.tsx`, `components/crm/record-path.tsx`, `components/crm/activity-feed.tsx`, `app/(app)/companies/[id]/page.tsx` | Shared 4-column `<HighlightsPanel>`, `<RecordPath>` (`aria-current="step"`), and inline `<ActivityFeed>` composer + chronological feed posting to `POST /api/activities` |
| PH HVAC picklists | `lib/picklists.ts`, `lib/picklists.test.ts` | Philippine regions (`NCR`, `REGION_VII`, etc.), HVAC system types (VRF/VRV, Chilled Water, DX, Cleanroom, BMS), delivery scopes, building sectors, PH payment terms |
| Custom fields & 50k benchmark | `docs/CUSTOM_FIELDS_DESIGN.md`, `scripts/benchmark-listview.ts` | Hybrid relational + `JSONB` GIN + promoted B-Tree expression index design (C-8); 50k-row client + Postgres `EXPLAIN ANALYZE` benchmark script |

## 50,000-Row Benchmark Evidence (`scripts/benchmark-listview.ts --db`)

- **50,000-row client filter (`region + value -> 11,322 rows`)**: `4.25 ms` (sub-5ms across runs)
- **Numeric sort (`11,322 rows`)**: `20.33 ms`
- **Kanban stage grouping (`8 stages`)**: `3.68 ms`
- **Column visibility resolution**: `0.27 ms`
- **CSV serialization (`500 rows`)**: `2.49 ms`
- **Postgres `EXPLAIN ANALYZE` (`LIMIT 50 WHERE deleted_at IS NULL ORDER BY created_at DESC`)**: `0.379 ms` server execution (`top-N heapsort`, `38kB` memory)
