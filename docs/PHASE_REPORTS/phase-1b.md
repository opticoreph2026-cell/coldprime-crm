# PHASE REPORT — Phase 1b: Full ListView, Record Experience & PH Picklists

Release: R1 (Revenue spine) · Cut line: Phases 0–6
Status: **IN PROGRESS (Slices 1–2 built — ListView + Kanban rolled out across all 6 core lists, ActivityFeed composer, RecordPath, HighlightsPanel, PH HVAC Picklists).**
Created: 2026-12-14

## Delivered in Slices 1–2

| Area | Files | Notes |
|---|---|---|
| ListView state, Kanban & CSV engine | `lib/list-view.ts`, `lib/list-view.test.ts` | Deterministic sorting (`sortRowsBy`), locked-column resolution (`resolveVisibleColumnKeys`), `groupRowsByStage`, RFC-4180 `exportRowsToCsv`, built-in + custom view merging, `localStorage` persistence |
| Reusable `<ListView>` + Kanban | `components/crm/list-view.tsx` | Saved view switcher (+ save/delete custom views), Table/Kanban view switcher, drag-and-drop + accessible `<select>` stage move in Kanban, column visibility picker + reset, `aria-sort` sortable headers, multi-row selection + bulk actions |
| Core object list rollouts | `app/(app)/companies/page.tsx`, `leads/page.tsx`, `projects/page.tsx`, `contacts/page.tsx`, `vendors/page.tsx`, `products/page.tsx` | `<ListView>` enabled on Companies, Leads (+ Pipeline Kanban), Projects (+ Delivery Kanban), Contacts, Vendors, and Products, with built-in saved views and CSV export bulk actions |
| Record chrome & `<ActivityFeed>` | `components/crm/highlights-panel.tsx`, `components/crm/record-path.tsx`, `components/crm/activity-feed.tsx`, `app/(app)/companies/[id]/page.tsx` | Extracted shared 4-column `<HighlightsPanel>`, `<RecordPath>` (`aria-current="step"`), and inline `<ActivityFeed>` composer + chronological feed posting to `POST /api/activities` |
| PH HVAC picklists | `lib/picklists.ts`, `lib/picklists.test.ts` | Philippine regions (`NCR`, `REGION_VII`, etc.), HVAC system types (VRF/VRV, Chilled Water, DX, Cleanroom, BMS), delivery scopes, building sectors, PH payment terms |

## Remaining in Phase 1b

- Cross-device DB-backed `SavedView` model + Setup UX consolidation.
- Custom-field indexing design + 50k-row list/filter performance benchmark + full Phase 1b acceptance checklist.
