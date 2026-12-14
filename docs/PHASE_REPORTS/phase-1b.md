# PHASE REPORT — Phase 1b: Full ListView, Record Experience & PH Picklists

Release: R1 (Revenue spine) · Cut line: Phases 0–6
Status: **IN PROGRESS (Slice 1 built — ListView, Saved Views, Column Picker, Mass Export, RecordPath, HighlightsPanel, PH HVAC Picklists).**
Created: 2026-12-14

## Delivered in Slice 1

| Area | Files | Notes |
|---|---|---|
| ListView state & persistence | `lib/list-view.ts`, `lib/list-view.test.ts` | Deterministic sorting (`sortRowsBy`), locked-column resolution (`resolveVisibleColumnKeys`), built-in + custom view merging, `localStorage` persistence |
| Reusable `<ListView>` | `components/crm/list-view.tsx`, `app/(app)/companies/page.tsx` | Saved view switcher (+ save/delete custom views), column visibility picker + reset, `aria-sort` sortable headers, multi-row selection + CSV bulk export |
| Record chrome primitives | `components/crm/highlights-panel.tsx`, `components/crm/record-path.tsx`, `app/(app)/companies/[id]/page.tsx` | Extracted shared 4-column `<HighlightsPanel>` and `<RecordPath>` (`aria-current="step"` semantic stage progression) |
| PH HVAC picklists | `lib/picklists.ts`, `lib/picklists.test.ts` | Philippine regions (`NCR`, `REGION_VII`, etc.), HVAC system types (VRF/VRV, Chilled Water, DX, Cleanroom, BMS), delivery scopes, building sectors, PH payment terms |

## Next Slices in Phase 1b

- Roll out `<ListView>` across Contacts, Leads, Projects, Vendors, and Products + add Kanban board mode and inline edit support.
- Extract `<ActivityTimeline>` / `<FeedPanel>` and related lists for record pages.
- Consolidate Setup UX, add custom-field indexing design, and run the 50k-row list/filter performance benchmark + acceptance checklist.
