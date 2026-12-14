-- Phase 1a: soft-delete (deleted_at) and optimistic concurrency (version)
-- on core CRM tables (companies, contacts, leads, projects).
-- Additive and idempotent.

ALTER TABLE "companies"
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP(3);

ALTER TABLE "contacts"
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP(3);

ALTER TABLE "leads"
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP(3);

ALTER TABLE "projects"
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "companies_branch_id_deleted_at_idx" ON "companies"("branch_id", "deleted_at");
CREATE INDEX IF NOT EXISTS "contacts_branch_id_deleted_at_idx" ON "contacts"("branch_id", "deleted_at");
CREATE INDEX IF NOT EXISTS "leads_branch_id_deleted_at_idx" ON "leads"("branch_id", "deleted_at");
CREATE INDEX IF NOT EXISTS "projects_branch_id_deleted_at_idx" ON "projects"("branch_id", "deleted_at");
