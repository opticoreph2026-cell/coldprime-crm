# UI AUDIT — Coldprime CRM (Phase 0)

Purpose: confirm or correct spec `COLDPRIME_FEATURE_SPEC.md` §1 rows against the live UI.
Method: code inspection refreshed 2026-12-15 at commit `7fd1034`; the original snapshot was `935e95f`.

## Owner close-out sign-off (2026-12-15)

Julius directed Phase 0 to proceed to close-out. The refreshed code-level audit found no blocking spec conflicts in the Phase 0 gate; the unchecked live-visual walkthrough boxes below are retained as a UI acceptance follow-up under Phase 1b, not an open Phase 0 gate item.

Legend: **Keep** = ship as-is · **Change** = rework to shell pattern · **Remove** = delete ·
**Add** = new in Phase 1 shell.

## Shell (code complete 2026-12-15 — awaiting Julius verdict)

| Spec §1 element | Current state | Verdict | Notes |
|---|---|---|---|
| Global header (search `/`, quick create `+`, notifications, branch switcher) | Built in `components/shell/app-shell.tsx`; header includes launcher, search trigger, quick create, notifications and branch menu | ⬜ verify | Search is navigation-only (command palette); notifications are recent-alert based; branch switch calls `/api/auth/switch-branch` |
| App launcher (waffle) | Built in `components/shell/app-launcher.tsx` | ⬜ verify | 6 sections: Sales, Design, Purchasing, Operations, Projects, Admin/Setup |
| Per-app tab bar with `▾` | `lib/apps.ts` defines app tabs; app shell renders the header launcher | ⬜ verify | Confirm the `▾` overflow behaviour on narrow viewports |
| Workspace console tabs persist across refresh | Built in `components/shell/workspace-tabs.tsx` (`localStorage`, up to 8 tabs, pinned Home) | ⬜ verify | Close/reset controls included |

## Existing screens (code-derived, needs live verification)

| Screen | Route | Current tabs/structure | Spec target | Verdict |
|---|---|---|---|---|
| Login | `/login` | Public, credential sign-in, rate-limited | Keep (auth re-read semantics) | ⬜ verify |
| Dashboard | `/dashboard` | Stats cards + quick actions incl. "Create an email template" | Home "My Day" + builders | **Change** |
| Companies list | `/companies` | `<ListView>` with saved views, filters, column picker, CSV export | List view (saved views, filters, column picker) | ⬜ verify |
| Company detail | `/companies/[id]` | Highlights + Path + ActivityFeed + detail tabs | Record page: highlights + Path + Details/Related/Files/Activity | ⬜ verify |
| Contacts | `/contacts` | `<ListView>` | Related list on company record + standalone list | ⬜ verify |
| Leads | `/leads` | `<ListView>` + Pipeline Kanban | Opportunity object + remaining Lead with Convert (Phase 2) | ⬜ verify |
| Emails | `/emails` | Bulk Send / Templates / Sent History / Mailbox tabs | In-record composer; bulk send flag-gated off | **Change** (in-record composer still Phase 5) |
| Email Templates | `/email-templates` | List + form | Setup → templates | **Change** |
| Import | `/import-export` | Workbook preview + merge | Import page → Setup wizard | **Change** |
| Users | `/users` | List | Setup → users + permission sets | **Change** |
| Statuses | `/admin/statuses` | Reorderable list | Setup → statuses + semantic stages | **Change** |
| Vendors | `/vendors` | + import | Vendor → item master / price book (Phase 3) | **Change** |
| Products | `/products` | + price-list import | Product → sell-side price book | **Change** |
| Reports | `/reports` | Weekly report + XLSX/PDF export | Report/dashboard builder (Phase 12) | **Change** |
| Activities | (embedded) | — | Activity timeline on record pages | **Change** |

## Keep / Change / Remove / Add (spec §1) — initial read

**Keep:** auth re-read semantics, route pattern, zod `parseOr400`, AuditLog/ImportBatch, email guard + IMAP, weekly report engine, vendor/product data, configurable statuses, cost gating, test discipline.

**Change:** flat sidebar → app shell (**done 2026-12-14**); Lead row → Opportunity + real Lead (Phase 2); 8-tab company page → record page (**done**); tables → list views (**done for Companies, Contacts, Leads, Projects, Vendors, Products**); standalone emails → in-record composer (Phase 5); dashboard → Home "My Day" + builders; Product → item master/price book; status-name checks → semantic stages (Phase 2 task 0); import page → Setup wizard; statuses/users → consolidated Setup.

**Remove:** empty `src/`, inline style helpers, `xlsx` CDN tarball (done → exceljs), duplicate template path, bulk send behind admin flag (done → flag-gated off), `SEED_KEY` (never implemented), in-memory rate limiter → shared store (done → Postgres), free-typed pipeline value.

**Add:** Lead object with Convert, quotation spine, item master + multi-vendor price book, purchasing requisition/RFQ/PO, operations warehouse/crews, projects Gantt, billing invoices/2307, permission sets + FLS, event outbox (done skeleton), report/dashboard builder, numbering series.

## Open questions for Julius (UI)

1. Confirm the 6-section app split (Sales · Design · Purchasing · Operations · Projects · Admin/Setup) with Billing inside Projects (C-5, accepted).
2. Confirm "Feed" (not "Chatter") for the activity timeline (C-7, accepted).
3. Which of the 20 existing screens are rebuilt in Phase 1 vs left as-is until their phase?
4. Login rate-limit policy (10 attempts/15 min/IP) — keep or adjust?

## Verification checklist (live visual follow-up; code-level items verified 2026-12-15)

- [ ] Login page loads, rate limit returns 429 after 10 attempts
- [ ] App launcher opens with the 6 expected sections and closes on Escape
- [ ] Workspace tabs persist across a hard refresh and close/reset correctly
- [ ] Company detail shows highlights + Path + ActivityFeed
- [ ] Companies/Leads/Projects lists expose saved views, column picker, sorting and CSV export
- [ ] Emails page has Bulk Send / Templates / Sent History / Mailbox, with bulk send gated off
- [ ] Reports page exports XLSX + PDF
- [ ] Dashboard shows stats + quick actions
- [ ] No Salesforce logos/icons/trademarked names in UI (lucide-react only)
