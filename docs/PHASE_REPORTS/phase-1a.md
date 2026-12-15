# PHASE REPORT — Phase 1a: Platform Core & Shell

Release: R1 (Revenue spine) · Cut line: Phases 0–6
Status: **NOT MET (2026-12-15 gate review).** Retained: shell chrome, `lib/access.ts` policy, `DocumentSequence`, soft-delete/optimistic concurrency, workspace tabs, WCAG AA light-theme work. Missing: permission sets and per-user capabilities; app/tab visibility computed from permission sets; executable access matrix on every sensitive route; `tests/access/`; Opportunity registry object and generated list/record pages. See `docs/DECISIONS.md` C-15/C-16.
Created: 2026-12-14 · Updated: 2026-12-15

## Delivered

| Area | Files | Notes |
|---|---|---|
| Central access policy & FLS | `lib/access.ts`, `lib/cost.ts`, `lib/access.test.ts` | Role capabilities (`HEAD_ADMIN`, `BRANCH_ADMIN`, `STAFF`), `ROUTE_ACCESS_MATRIX`, server-side `projectForRole`, `canAccessBranchRecord` |
| Core CRM object registry | `lib/objects.ts` | Canonical definitions for Company, Contact, Lead, Project, Activity, Vendor, Product + `resolveRouteLabel` |
| Transactional numbering & Setup UI | `prisma/schema.prisma`, `prisma/migrations/016_document_sequence.sql`, `lib/sequence.ts`, `lib/sequence.test.ts`, `app/api/admin/sequences/route.ts`, `app/(app)/admin/sequences/page.tsx`, `lib/apps.ts` | `DocumentSequence` model seeded at `quote:CEC` (`lastNumber = 757`, next = **`CEC0758`**); atomic `UPDATE ... RETURNING` allocator; non-decreasing admin update guard; Setup `/admin/sequences` UI (`HEAD_ADMIN`) |
| Soft-delete & optimistic concurrency | `prisma/schema.prisma`, `prisma/migrations/017_soft_delete_concurrency.sql`, `lib/concurrency.ts`, `lib/concurrency.test.ts`, `lib/validations/{company,contact,lead,project}.ts`, CRM API routes & UI pages | Added `version` (`@default(1)`) and `deletedAt` across `Company`, `Contact`, `Lead`, `Project`; transactional soft-delete (`SOFT_DELETE` audit log) & active-record guards across reads/exports/search/emails/activities/documents; atomic `version` conflict checks (`409 CONFLICT`) wired into UI forms and inline status updates |
| Live database sync | `prisma/migrations/014`–`019`, `scripts/db-schema-audit.ts` | Applied `014_rate_limit.sql`, `015_event_outbox.sql`, `016_document_sequence.sql`, `017_soft_delete_concurrency.sql`, `018_saved_views.sql`, and (on 2026-12-15, after C-19 backup evidence and owner authorization) `019_repair_constraints.sql` to live Supabase DB. The extended audit on 2026-12-15 parses **22 models** and reports **37/37 FKs and 66/66 indexes matched — 0 drift**. |
| Persistent workspace tabs | `components/shell/workspace-tabs.tsx`, `components/shell/app-shell.tsx` | `localStorage`-backed workspace tab bar (up to 8 tabs, pinned Home, dynamic detail labels, close/reset controls) |
| Setup & Products polish | `app/(app)/products/page.tsx`, `users/page.tsx`, `admin/statuses/page.tsx`, `email-templates/page.tsx`, `import-export/page.tsx` | Unified design tokens, `Table`, `FormField`, `SearchInput`, `ErrorBanner`/`NoticeBanner`, `lucide-react` icons, and `sonner` toasts |
| WCAG 2.1 AA & keyboard audit | `app/globals.css`, `lib/dialog-focus.ts`, `components/ui/index.tsx`, `components/shell/app-launcher.tsx`, `components/shell/workspace-tabs.tsx`, `components/shell/app-shell.tsx` | Global `:focus-visible` outlines (`2px solid var(--ring)`), focus trap + initial focus + focus restore in `Modal` & `AppLauncher`, un-nested interactive `<button>` from `<Link>` in `WorkspaceTabs`, `tabIndex={-1}` on `#main-content` skip target, `role="status"` on `LoadingState`, and `text-brand-dark` (`#014486` on `#eef4ff`, ~8.9:1) for small badge/menu AA contrast. **Dark-mode R1 decision:** standardized on high-contrast light shell for R1; dark theme deferred post-R1. |

## Verification Gate

- `prisma validate`, `tsc --noEmit`, `eslint`, `vitest`, and `db:check` pass. The extended `db-schema-audit.ts` runs green in CI on an allocated Postgres 16 (run #37, `74f4c9b`, 2026-12-15, including `019`). Against **live production** it now reports **37/37 FKs, 66/66 indexes, 0 drift** after `019_repair_constraints.sql` was applied on 2026-12-15. Phase 1a remains **NOT MET** only because of the permission-set, app-visibility, access-enforcement, and Opportunity-registry gaps listed above.
