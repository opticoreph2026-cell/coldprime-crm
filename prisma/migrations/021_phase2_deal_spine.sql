-- Phase 2: Deal spine.
-- 1) Physically rename the legacy Lead table/model to Opportunity while
--    preserving ids, audit history, documents and ImportBatch provenance.
-- 2) Add the true Lead (Inquiry) table, account relationships, contact roles,
--    competitors, bid tracker fields, win/loss outcome fields, activity
--    task/event/call/note extensions and status semantics/probabilities.
--
-- Additive, idempotent and safe to re-run. Existing lead rows are preserved
-- 1:1 as opportunities; estimatedValue is copied to legacy_amount and
-- reconciled in scripts/reconcile-phase2-migration.ts.

-- ---------------------------------------------------------------------------
-- 1. Rename legacy leads -> opportunities
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'leads'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'opportunities'
  ) THEN
    ALTER TABLE "leads" RENAME TO "opportunities";
  END IF;
END $$;

-- Production's pre-021 table was created by an earlier schema push and kept
-- the legacy camelCase names for these two columns. Normalize them to the
-- Phase 2 schema names before creating or validating dependent indexes/FKs.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'opportunities' AND column_name = 'companyId'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'opportunities' AND column_name = 'company_id'
  ) THEN
    ALTER TABLE "opportunities" RENAME COLUMN "companyId" TO "company_id";
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'opportunities' AND column_name = 'contactId'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'opportunities' AND column_name = 'contact_id'
  ) THEN
    ALTER TABLE "opportunities" RENAME COLUMN "contactId" TO "contact_id";
  END IF;
END $$;

-- Free the legacy leads_* index names so the new inquiry table can use them.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT indexname FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'opportunities'
      AND left(indexname, 6) = 'leads_'
  LOOP
    EXECUTE format(
      'ALTER INDEX %I RENAME TO %I',
      r.indexname,
      'opportunities_' || substr(r.indexname, 7)
    );
  END LOOP;
END $$;

-- Preserve document links across the rename (lead_id -> opportunity_id).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'documents' AND column_name = 'lead_id'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'documents' AND column_name = 'opportunity_id'
  ) THEN
    ALTER TABLE "documents" RENAME COLUMN "lead_id" TO "opportunity_id";
  END IF;
END $$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT indexname FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'documents'
      AND indexname = 'documents_lead_id_idx'
  LOOP
    EXECUTE 'ALTER INDEX "documents_lead_id_idx" RENAME TO "documents_opportunity_id_idx"';
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 2. New tables (order matters for foreign keys)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "competitors" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "brands_carried" TEXT,
  "typical_pricing" TEXT,
  "website" TEXT,
  "notes" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "competitors_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "competitors_branch_id_name_key" ON "competitors"("branch_id", "name");
CREATE INDEX IF NOT EXISTS "competitors_branch_id_idx" ON "competitors"("branch_id");
CREATE INDEX IF NOT EXISTS "competitors_branch_id_deleted_at_idx" ON "competitors"("branch_id", "deleted_at");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'competitors_branch_id_fkey' AND conrelid = '"competitors"'::regclass
  ) THEN
    ALTER TABLE "competitors"
      ADD CONSTRAINT "competitors_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "leads" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "company_id" TEXT,
  "contact_id" TEXT,
  "title" TEXT,
  "company_name" TEXT,
  "contact_name" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "source" TEXT,
  "type" "LeadType" NOT NULL DEFAULT 'PROJECT_BID',
  "status" TEXT NOT NULL DEFAULT 'New',
  "priority" TEXT NOT NULL DEFAULT 'Medium',
  "disqualification_reason" TEXT,
  "disqualification_notes" TEXT,
  "notes" TEXT,
  "assigned_to" TEXT,
  "converted_at" TIMESTAMP(3),
  "converted_company_id" TEXT,
  "converted_contact_id" TEXT,
  "converted_opportunity_id" TEXT,
  "converted_by_id" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "deleted_at" TIMESTAMP(3),
  "date_added" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "leads_branch_id_idx" ON "leads"("branch_id");
CREATE INDEX IF NOT EXISTS "leads_branch_id_deleted_at_idx" ON "leads"("branch_id", "deleted_at");
CREATE INDEX IF NOT EXISTS "leads_branch_id_status_idx" ON "leads"("branch_id", "status");
CREATE INDEX IF NOT EXISTS "leads_branch_id_email_idx" ON "leads"("branch_id", "email");
CREATE INDEX IF NOT EXISTS "leads_company_id_idx" ON "leads"("company_id");
CREATE INDEX IF NOT EXISTS "leads_contact_id_idx" ON "leads"("contact_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leads_branch_id_fkey' AND conrelid = '"leads"'::regclass
  ) THEN
    ALTER TABLE "leads"
      ADD CONSTRAINT "leads_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leads_company_id_fkey' AND conrelid = '"leads"'::regclass
  ) THEN
    ALTER TABLE "leads"
      ADD CONSTRAINT "leads_company_id_fkey"
      FOREIGN KEY ("company_id") REFERENCES "companies"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leads_contact_id_fkey' AND conrelid = '"leads"'::regclass
  ) THEN
    ALTER TABLE "leads"
      ADD CONSTRAINT "leads_contact_id_fkey"
      FOREIGN KEY ("contact_id") REFERENCES "contacts"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "account_relationships" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "from_company_id" TEXT NOT NULL,
  "to_company_id" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "account_relationships_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "account_relationships_from_company_id_to_company_id_role_key"
  ON "account_relationships"("from_company_id", "to_company_id", "role");
CREATE INDEX IF NOT EXISTS "account_relationships_branch_id_idx" ON "account_relationships"("branch_id");
CREATE INDEX IF NOT EXISTS "account_relationships_from_company_id_idx" ON "account_relationships"("from_company_id");
CREATE INDEX IF NOT EXISTS "account_relationships_to_company_id_idx" ON "account_relationships"("to_company_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'account_relationships_branch_id_fkey' AND conrelid = '"account_relationships"'::regclass
  ) THEN
    ALTER TABLE "account_relationships"
      ADD CONSTRAINT "account_relationships_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'account_relationships_from_company_id_fkey' AND conrelid = '"account_relationships"'::regclass
  ) THEN
    ALTER TABLE "account_relationships"
      ADD CONSTRAINT "account_relationships_from_company_id_fkey"
      FOREIGN KEY ("from_company_id") REFERENCES "companies"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'account_relationships_to_company_id_fkey' AND conrelid = '"account_relationships"'::regclass
  ) THEN
    ALTER TABLE "account_relationships"
      ADD CONSTRAINT "account_relationships_to_company_id_fkey"
      FOREIGN KEY ("to_company_id") REFERENCES "companies"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Account (Company) extensions: parent/child, TIN, registered name, address
-- ---------------------------------------------------------------------------
ALTER TABLE "companies"
  ADD COLUMN IF NOT EXISTS "registered_name" TEXT,
  ADD COLUMN IF NOT EXISTS "tin" TEXT,
  ADD COLUMN IF NOT EXISTS "parent_company_id" TEXT,
  ADD COLUMN IF NOT EXISTS "barangay" TEXT,
  ADD COLUMN IF NOT EXISTS "city" TEXT,
  ADD COLUMN IF NOT EXISTS "province" TEXT;

CREATE INDEX IF NOT EXISTS "companies_branch_id_tin_idx" ON "companies"("branch_id", "tin");
CREATE INDEX IF NOT EXISTS "companies_parent_company_id_idx" ON "companies"("parent_company_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'companies_parent_company_id_fkey' AND conrelid = '"companies"'::regclass
  ) THEN
    ALTER TABLE "companies"
      ADD CONSTRAINT "companies_parent_company_id_fkey"
      FOREIGN KEY ("parent_company_id") REFERENCES "companies"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Opportunity extensions: legacy amount, path, bid tracker, win/loss
-- ---------------------------------------------------------------------------
ALTER TABLE "opportunities"
  ADD COLUMN IF NOT EXISTS "legacy_amount" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "owner_id" TEXT,
  ADD COLUMN IF NOT EXISTS "next_step" TEXT,
  ADD COLUMN IF NOT EXISTS "close_date" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "products_of_interest" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "team_members" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "competitor_id" TEXT,
  ADD COLUMN IF NOT EXISTS "outcome_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "outcome_notes" TEXT,
  ADD COLUMN IF NOT EXISTS "outcome_price_gap" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "outcome_recorded_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "outcome_recorded_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "bid_invitation_date" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "bid_deadline" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "pre_bid_conference_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "site_visit_date" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "bid_bond_required" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "bid_bond_amount" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "bid_submission_status" TEXT;

-- Preserve legacy typed amounts in a dedicated field; the original
-- estimatedValue column stays in place for compatibility.
UPDATE "opportunities"
SET "legacy_amount" = "estimatedValue"
WHERE "legacy_amount" IS NULL AND "estimatedValue" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "opportunities_branch_id_bid_deadline_idx"
  ON "opportunities"("branch_id", "bid_deadline");
CREATE INDEX IF NOT EXISTS "opportunities_branch_id_close_date_idx"
  ON "opportunities"("branch_id", "close_date");
CREATE INDEX IF NOT EXISTS "opportunities_contact_id_idx" ON "opportunities"("contact_id");
CREATE INDEX IF NOT EXISTS "opportunities_owner_id_idx" ON "opportunities"("owner_id");
CREATE INDEX IF NOT EXISTS "opportunities_competitor_id_idx" ON "opportunities"("competitor_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'opportunities_owner_id_fkey' AND conrelid = '"opportunities"'::regclass
  ) THEN
    ALTER TABLE "opportunities"
      ADD CONSTRAINT "opportunities_owner_id_fkey"
      FOREIGN KEY ("owner_id") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'opportunities_competitor_id_fkey' AND conrelid = '"opportunities"'::regclass
  ) THEN
    ALTER TABLE "opportunities"
      ADD CONSTRAINT "opportunities_competitor_id_fkey"
      FOREIGN KEY ("competitor_id") REFERENCES "competitors"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'opportunities_outcome_recorded_by_id_fkey' AND conrelid = '"opportunities"'::regclass
  ) THEN
    ALTER TABLE "opportunities"
      ADD CONSTRAINT "opportunities_outcome_recorded_by_id_fkey"
      FOREIGN KEY ("outcome_recorded_by_id") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Contact roles on opportunities (S3)
CREATE TABLE IF NOT EXISTS "opportunity_contact_roles" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "opportunity_id" TEXT NOT NULL,
  "contact_id" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "is_primary" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "opportunity_contact_roles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "opportunity_contact_roles_opportunity_id_contact_id_role_key"
  ON "opportunity_contact_roles"("opportunity_id", "contact_id", "role");
CREATE INDEX IF NOT EXISTS "opportunity_contact_roles_branch_id_idx" ON "opportunity_contact_roles"("branch_id");
CREATE INDEX IF NOT EXISTS "opportunity_contact_roles_opportunity_id_idx" ON "opportunity_contact_roles"("opportunity_id");
CREATE INDEX IF NOT EXISTS "opportunity_contact_roles_contact_id_idx" ON "opportunity_contact_roles"("contact_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'opportunity_contact_roles_branch_id_fkey' AND conrelid = '"opportunity_contact_roles"'::regclass
  ) THEN
    ALTER TABLE "opportunity_contact_roles"
      ADD CONSTRAINT "opportunity_contact_roles_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'opportunity_contact_roles_opportunity_id_fkey' AND conrelid = '"opportunity_contact_roles"'::regclass
  ) THEN
    ALTER TABLE "opportunity_contact_roles"
      ADD CONSTRAINT "opportunity_contact_roles_opportunity_id_fkey"
      FOREIGN KEY ("opportunity_id") REFERENCES "opportunities"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'opportunity_contact_roles_contact_id_fkey' AND conrelid = '"opportunity_contact_roles"'::regclass
  ) THEN
    ALTER TABLE "opportunity_contact_roles"
      ADD CONSTRAINT "opportunity_contact_roles_contact_id_fkey"
      FOREIGN KEY ("contact_id") REFERENCES "contacts"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 5. Activity extensions: tasks, events, calls, notes, recurrence, links
-- ---------------------------------------------------------------------------
ALTER TABLE "activities"
  ADD COLUMN IF NOT EXISTS "opportunity_id" TEXT,
  ADD COLUMN IF NOT EXISTS "lead_id" TEXT,
  ADD COLUMN IF NOT EXISTS "category" TEXT NOT NULL DEFAULT 'call',
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'Completed',
  ADD COLUMN IF NOT EXISTS "assignee_id" TEXT,
  ADD COLUMN IF NOT EXISTS "due_date" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "end_date" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "all_day" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "completed_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "recurrence_rule" TEXT,
  ADD COLUMN IF NOT EXISTS "recurrence_until" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "recurrence_interval" INTEGER,
  ADD COLUMN IF NOT EXISTS "series_id" TEXT;

CREATE INDEX IF NOT EXISTS "activities_opportunity_id_idx" ON "activities"("opportunity_id");
CREATE INDEX IF NOT EXISTS "activities_lead_id_idx" ON "activities"("lead_id");
CREATE INDEX IF NOT EXISTS "activities_assignee_id_idx" ON "activities"("assignee_id");
CREATE INDEX IF NOT EXISTS "activities_due_date_idx" ON "activities"("due_date");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'activities_opportunity_id_fkey' AND conrelid = '"activities"'::regclass
  ) THEN
    ALTER TABLE "activities"
      ADD CONSTRAINT "activities_opportunity_id_fkey"
      FOREIGN KEY ("opportunity_id") REFERENCES "opportunities"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'activities_lead_id_fkey' AND conrelid = '"activities"'::regclass
  ) THEN
    ALTER TABLE "activities"
      ADD CONSTRAINT "activities_lead_id_fkey"
      FOREIGN KEY ("lead_id") REFERENCES "leads"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'activities_assignee_id_fkey' AND conrelid = '"activities"'::regclass
  ) THEN
    ALTER TABLE "activities"
      ADD CONSTRAINT "activities_assignee_id_fkey"
      FOREIGN KEY ("assignee_id") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 6. Status semantics + probabilities, and split lead/opportunity statuses
-- ---------------------------------------------------------------------------
ALTER TABLE "status_definitions"
  ADD COLUMN IF NOT EXISTS "semantic" TEXT,
  ADD COLUMN IF NOT EXISTS "probability" INTEGER;

-- Legacy rows used type "lead" for the opportunity pipeline (C-16 interim
-- adapter). Move only not-yet-classified legacy rows to "opportunity"; new
-- inquiry rows inserted below always carry a semantic.
UPDATE "status_definitions"
SET "type" = 'opportunity'
WHERE "type" = 'lead' AND "semantic" IS NULL;

UPDATE "status_definitions"
SET
  "semantic" = CASE "name"
    WHEN 'New' THEN 'open'
    WHEN 'Contacted' THEN 'open'
    WHEN 'Documents Submitted' THEN 'open'
    WHEN 'Under Review' THEN 'open'
    WHEN 'Quotation Sent' THEN 'open'
    WHEN 'Negotiation' THEN 'open'
    WHEN 'Technical Discussion' THEN 'open'
    WHEN 'Proposal Sent' THEN 'open'
    WHEN 'Won' THEN 'won'
    WHEN 'Accredited' THEN 'won'
    WHEN 'Confirmed' THEN 'won'
    WHEN 'Lost' THEN 'lost'
    WHEN 'Rejected' THEN 'lost'
    WHEN 'Inactive' THEN 'lost'
    WHEN 'On Hold' THEN 'on_hold'
    WHEN 'Nurture' THEN 'nurture'
    ELSE 'open'
  END,
  "probability" = COALESCE("probability", CASE "name"
    WHEN 'New' THEN 10
    WHEN 'Contacted' THEN 20
    WHEN 'Documents Submitted' THEN 40
    WHEN 'Under Review' THEN 60
    WHEN 'Quotation Sent' THEN 40
    WHEN 'Negotiation' THEN 70
    WHEN 'Technical Discussion' THEN 40
    WHEN 'Proposal Sent' THEN 60
    WHEN 'Won' THEN 100
    WHEN 'Accredited' THEN 100
    WHEN 'Confirmed' THEN 100
    WHEN 'Lost' THEN 0
    WHEN 'Rejected' THEN 0
    WHEN 'Inactive' THEN 0
    WHEN 'On Hold' THEN 25
    WHEN 'Nurture' THEN 15
    ELSE 0
  END)
WHERE "type" = 'opportunity' AND "semantic" IS NULL;

-- Default inquiry statuses per branch: New -> Contacted -> Qualified / Disqualified
INSERT INTO "status_definitions"
  ("id", "branch_id", "name", "type", "semantic", "probability", "sortOrder", "isActive", "created_at", "updated_at")
SELECT
  'sd_' || md5(b."id" || ':lead:' || v.name),
  b."id",
  v.name,
  'lead',
  v.semantic,
  v.probability,
  v.sort_order,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "branches" b
CROSS JOIN (VALUES
  ('New', 'open', 10, 10),
  ('Contacted', 'open', 30, 20),
  ('Qualified', 'open', 60, 30),
  ('Disqualified', 'disqualified', 0, 40),
  ('Converted', 'converted', 100, 50)
) AS v(name, semantic, probability, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM "status_definitions" sd
  WHERE sd."branch_id" = b."id" AND sd."type" = 'lead' AND sd."name" = v.name
);
