# Coldprime CRM

Customer Relationship Management system for **Coldprime Enterprises Corporation** — *Engineered HVAC & Indoor Air Quality Solutions*.

Companies (accounts), contacts, opportunities, accreditations, inquiries (leads), projects and activities live in the CRM; upstream suppliers and materials live in a separate **Vendors / Products** domain.

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

Copy `.env.example` to `.env` and fill in the database and auth values:

```bash
cp .env.example .env
```

### 3. Set Up the Database

For a local database, push the Prisma schema and generate the client:

```bash
npx prisma generate
npx prisma db push
```

SQL migrations live in `prisma/migrations/` and are applied with the raw-SQL runner (`scripts/db-run-migration.ts`), not `prisma migrate`. `npm run db:check` validates the sequential migration numbering.

### 4. Seed Reference Data

```bash
npm run seed
```

The seed is idempotent and creates only reference data: branches (Cebu and Manila), users, status definitions (company, project, activity, industry, opportunity and inquiry) and the shared `CEC` document sequence. It does **not** create demo companies, leads, vendors or products. `SEED_ADMIN_PASSWORD` (or `ADMIN_PASSWORD`) must be set before running the seed.

### 5. Run the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Checks

```bash
npx tsc --noEmit   # typecheck
npm run lint       # eslint (0 errors)
npm test           # vitest unit/access/validation tests
npm run build      # production build
npm run db:check   # sequential migration numbering
```

## Default Login

- **Email:** admin@coldprime.ph
- **Password:** from `SEED_ADMIN_PASSWORD` / `ADMIN_PASSWORD` in `.env`; never commit it (rotate with `scripts/rotate-admin-password.ts`).

## Modules

### Home / Dashboard
- Pipeline value and counts by status, follow-ups due/overdue, pending accreditations, recent activity and vendor totals.
- Quick-create actions filtered by the user's permission-set capabilities.

### Sales
- **Companies** (`/companies`, `/companies/[id]`): Account-style record page with highlights and details, accreditation summary, compact contacts/opportunities/projects with “View all” links, activity timeline, documents panel, account relationships, duplicate detection and merge.
- **Contacts** (`/contacts`, `/contacts/[id]`): contacts linked to companies, with filters and saved list views.
- **Opportunities** (`/opportunities`, `/opportunities/[id]`): deal spine with `PROJECT_BID` and `DESIGN_PARTNERSHIP` types, status definitions with semantic stages/probabilities, competitors, contact roles, bid tracker fields, win/loss outcomes, duplicate detection/merge, documents and activities. Legacy `/bids*` URLs redirect here.
- **Accreditations** (`/accreditations`, `/accreditations/[id]`): first-class accreditation records linked to a company, with status workflow, submitted/decision dates, notes, linked activities/documents and saved views. Legacy `/accreditation*` URLs redirect here.
- **Leads / Inquiries** (`/leads`, `/leads/[id]`): true Lead object with company/contact links, conversion summary and atomic conversion to an Opportunity.
- **Activities** (`/activities`): calls, meetings, site visits, follow-ups, tasks and manual emails logged against records. `Email` remains available as a manual activity type, but the application does not send email.
- **Competitors** (`/competitors`): competitor records used in opportunity win/loss tracking.

### Purchasing
- **Vendors** (`/vendors`): supplier records, vendor contacts and material price items, with cost/margin field-level security.
- **Products** (`/products`): product master data.

### Projects
- **Projects** (`/projects`, `/projects/[id]`): delivery status, details, linked company/contact, documents and activity timeline.
- **Reports** (`/reports`): weekly accomplishment report, KPIs, notes and PDF export.

### Setup
- **Users**, **Permission Sets** (stackable, additive capabilities), **Statuses**, **Numbering** (document sequences), and **Import & Export** (Excel import preview/merge and CSV/XLSX/PDF exports).

Retained redirects in `next.config.js`: `/emails*` and `/email-templates*` → `/dashboard`; `/bids*` → `/opportunities*`; `/accreditation*` → `/accreditations*`.

## Project Structure

```
coldprime-crm/
├── app/
│   ├── (app)/                  # Authenticated app shell routes
│   │   ├── accreditations/     # list + [id] record page
│   │   ├── activities/
│   │   ├── admin/              # statuses + sequences
│   │   ├── companies/          # list + Account-style [id] record
│   │   ├── competitors/
│   │   ├── contacts/
│   │   ├── dashboard/
│   │   ├── import-export/
│   │   ├── leads/              # list + [id] record
│   │   ├── opportunities/      # list + [id] record
│   │   ├── permission-sets/
│   │   ├── planned/            # placeholders for future apps/tabs
│   │   ├── products/
│   │   ├── projects/           # list + [id] record
│   │   ├── reports/
│   │   ├── users/
│   │   └── vendors/
│   ├── api/                    # Route handlers (companies, contacts, opportunities, accreditations, ...)
│   ├── login/
│   └── layout.tsx
├── components/
│   ├── crm/                    # ListView, ActivityFeed, DocumentsPanel, HighlightsPanel, RecordPath, ...
│   ├── shell/                  # App shell, sidebar, navigation
│   └── ui/                     # Shared UI primitives
├── lib/
│   ├── validations/            # Zod schemas
│   ├── reports/                # Weekly report + KPI mapping
│   ├── access.ts               # Capabilities, route policy, FLS
│   ├── objects.ts              # CRM object registry
│   ├── outbox.ts               # Outbox consumers (automation allowlist)
│   ├── status.ts               # Semantic status resolution
│   ├── prisma/                 # Generated Prisma client (gitignored build output)
│   └── ...
├── prisma/
│   ├── schema.prisma
│   ├── seed.ts
│   └── migrations/             # 001–023 sequential SQL migrations
├── scripts/                    # Migration runners, audits, fixtures and release checks
├── proxy.ts                    # Next.js proxy: auth gate, cron Bearer, rate limiting
├── vercel.json                 # Cron: /api/cron/outbox
└── .env.example
```

## Database

PostgreSQL via Prisma. Core tables include branches, users, permission_sets / permission_set_capabilities / user_permission_sets, companies, contacts, leads, opportunities, accreditations, projects, activities, competitors, account_relationships, opportunity_contact_roles, vendors, vendor_contacts, vendor_materials, products, documents, document_sequences, status_definitions, import_batches, saved_views, weekly_report_notes, EventOutbox, RateLimit and audit_logs.

Migrations are applied in order with:

```bash
npx tsx -r dotenv/config scripts/db-run-migration.ts <migration-file> --strict --transactional
```

## Environment Variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `AUTH_SECRET` | NextAuth JWT secret |
| `AUTH_ADMIN_EMAIL` | Admin email used by bootstrap/live scripts |
| `AUTH_ADMIN_PASSWORD` | Admin password fallback used by live scripts |
| `SEED_ADMIN_PASSWORD` | Admin password used by `npm run seed` (or `ADMIN_PASSWORD`) |
| `CRON_SECRET` | Bearer token required for `/api/cron/outbox` |

## Tech Stack

- **Frontend:** Next.js 16, React 19, Tailwind CSS 4
- **Backend:** Next.js Route Handlers
- **Database:** PostgreSQL + Prisma 7 (`@prisma/adapter-pg`)
- **Auth:** NextAuth v5 (JWT) with stackable permission sets
- **Excel:** ExcelJS (import + export)
- **PDF:** jsPDF + jspdf-autotable
- **Tests:** Vitest
