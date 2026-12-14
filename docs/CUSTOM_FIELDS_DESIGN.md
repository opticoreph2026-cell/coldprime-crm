# Custom Fields & Indexing Design (C-8)

Status: **DESIGN APPROVED FOR PHASE 1b** · Author: Coldprime Platform

## 1. Problem Statement
Coldprime needs tenant/object extensibility (extra HVAC equipment attributes, building metadata, BIR registration fields) without triggering destructive schema DDL every time Setup admins define a new field, while preserving sub-50ms server-side filtering and sorting up to 50k+ rows.

## 2. Hybrid Storage Architecture

| Tier | Storage | Best For | Index Strategy |
|---|---|---|---|
| **Tier 1 (Core & Frequently Queried)** | First-class typed Prisma columns (`companies.deleted_at`, `opportunities.stage`, `projects.region`) | Pipeline stages, foreign keys, dates, financial amounts | Composite B-Tree index `(branch_id, deleted_at, <field>)` |
| **Tier 2 (Dynamic Custom Fields)** | `custom_fields JSONB NOT NULL DEFAULT '{}'` on target tables + `CustomFieldDefinition` metadata table (`objectKey`, `fieldKey`, `label`, `type`, `picklistOptions`, `isIndexed`) | Infrequently filtered notes/specs, picklists, flags | Postgres `GIN (custom_fields jsonb_path_ops)` index for `@>` containment queries |
| **Tier 3 (Promoted Hot Custom Fields)** | Generated stored column (`ALTER TABLE ... ADD COLUMN cf_<key> ... GENERATED ALWAYS AS (...) STORED`) or B-Tree expression index (`((custom_fields->>'key'))`) | Admin-marked searchable/sortable custom fields (`isIndexed = true`) | Expression B-Tree index scoped with `WHERE deleted_at IS NULL` |

## 3. Validation, FLS & Query Guardrails
- Dynamic payloads are validated at runtime against the active `CustomFieldDefinition[]` schema before write (unknown keys stripped, picklist values checked against active options).
- Field-level visibility (`lib/access.ts` capability gates) filters restricted keys out of serialized DTOs and CSV exports **server-side** before leaving API routes.
- Saved views (`saved_views`) reference field keys cleanly; sorting on an unindexed JSON key is capped or warns admins in Setup to mark the field `isIndexed`.
