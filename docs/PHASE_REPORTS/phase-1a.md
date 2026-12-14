# PHASE REPORT — Phase 1a: Platform Core & Shell

Release: R1 (Revenue spine) · Cut line: Phases 0–6
Status: **IN PROGRESS (core foundations, soft-delete/concurrency, and sequence UI built; prod DB SQL apply & WCAG audit remaining).**
Created: 2026-12-14

## Delivered in this iteration

| Area | Files | Notes |
|---|---|---|
| Central access policy & FLS | `lib/access.ts`, `lib/cost.ts`, `lib/access.test.ts` | Role capabilities (`HEAD_ADMIN`, `BRANCH_ADMIN`, `STAFF`), `ROUTE_ACCESS_MATRIX`, server-side `projectForRole`, `canAccessBranchRecord` |
| Core CRM object registry | `lib/objects.ts` | Canonical definitions for Company, Contact, Lead, Project, Activity, Vendor, Product + `resolveRouteLabel` |
| Transactional numbering & Setup UI | `prisma/schema.prisma`, `prisma/migrations/016_document_sequence.sql`, `lib/sequence.ts`, `lib/sequence.test.ts`, `app/api/admin/sequences/route.ts`, `app/(app)/admin/sequences/page.tsx`, `lib/apps.ts` | `DocumentSequence` model seeded at `quote:CEC` (`lastNumber = 757`, next = **`CEC0758`**); atomic `UPDATE ... RETURNING` allocator; non-decreasing admin update guard; Setup `/admin/sequences` UI (`HEAD_ADMIN`) |
| Soft-delete & optimistic concurrency | `prisma/schema.prisma`, `prisma/migrations/017_soft_delete_concurrency.sql`, `lib/concurrency.ts`, `lib/concurrency.test.ts`, `lib/validations/{company,contact,lead,project}.ts`, CRM API routes & UI pages | Added `version` (`@default(1)`) and `deletedAt` across `Company`, `Contact`, `Lead`, `Project`; transactional soft-delete (`SOFT_DELETE` audit log) & active-record guards across reads/exports/search/emails/activities/documents; atomic `version` conflict checks (`409 CONFLICT`) wired into UI forms and inline status updates |
| Persistent workspace tabs | `components/shell/workspace-tabs.tsx`, `components/shell/app-shell.tsx` | `localStorage`-backed workspace tab bar (up to 8 tabs, pinned Home, dynamic detail labels, close/reset controls) |
| Setup & Products polish | `app/(app)/products/page.tsx`, `users/page.tsx`, `admin/statuses/page.tsx`, `email-templates/page.tsx`, `import-export/page.tsx` | Unified design tokens, `Table`, `FormField`, `SearchInput`, `ErrorBanner`/`NoticeBanner`, `lucide-react` icons, and `sonner` toasts |

## Remaining before full Phase 1a sign-off

- Apply `016_document_sequence.sql` and `017_soft_delete_concurrency.sql` to production Supabase (verified automatically in CI against Postgres 16).
- Keyboard-only / WCAG contrast walkthrough and dark-mode decision (if required for R1).
