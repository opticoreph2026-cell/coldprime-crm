-- Sales Lifecycle Overhaul, Cross-Entity Traceability & ClickUp-Style Quotation Assignment/Deadlines.
-- Additive and idempotent.

-- 1. Companies created directly or via Lead Convert start as Prospect.
ALTER TABLE "companies"
  ALTER COLUMN "status" SET DEFAULT 'Prospect';

-- 2. Project traceability back to winning Opportunity and accepted Quotation.
ALTER TABLE "projects"
  ADD COLUMN IF NOT EXISTS "opportunity_id" TEXT,
  ADD COLUMN IF NOT EXISTS "quotation_id" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projects_opportunity_id_fkey') THEN
    ALTER TABLE "projects"
      ADD CONSTRAINT "projects_opportunity_id_fkey"
      FOREIGN KEY ("opportunity_id") REFERENCES "opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projects_quotation_id_fkey') THEN
    ALTER TABLE "projects"
      ADD CONSTRAINT "projects_quotation_id_fkey"
      FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "projects_opportunity_id_idx" ON "projects"("opportunity_id");
CREATE INDEX IF NOT EXISTS "projects_quotation_id_idx" ON "projects"("quotation_id");

-- 3. Quotation ClickUp-style assignee, priority, preparation deadline, and lifecycle timestamps.
ALTER TABLE "quotations"
  ADD COLUMN IF NOT EXISTS "assignee_id" TEXT,
  ADD COLUMN IF NOT EXISTS "assigned_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "assigned_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "due_date" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "priority" TEXT NOT NULL DEFAULT 'Normal',
  ADD COLUMN IF NOT EXISTS "issued_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "accepted_at" TIMESTAMP(3);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'quotations_assignee_id_fkey') THEN
    ALTER TABLE "quotations"
      ADD CONSTRAINT "quotations_assignee_id_fkey"
      FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'quotations_assigned_by_id_fkey') THEN
    ALTER TABLE "quotations"
      ADD CONSTRAINT "quotations_assigned_by_id_fkey"
      FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "quotations_assignee_id_idx" ON "quotations"("assignee_id");
CREATE INDEX IF NOT EXISTS "quotations_due_date_idx" ON "quotations"("due_date");

-- 4. Repair Opportunity stage sort ordering and deactivate redundant Accreditation/duplicate stages
--    (while preserving any status still referenced by an existing non-deleted Opportunity).
UPDATE "status_definitions" SET "sortOrder" = 10, "semantic" = 'open', "probability" = 10, "isActive" = true
WHERE "type" = 'opportunity' AND "name" = 'New';

UPDATE "status_definitions" SET "sortOrder" = 20, "semantic" = 'open', "probability" = 20, "isActive" = true
WHERE "type" = 'opportunity' AND "name" = 'Contacted';

UPDATE "status_definitions" SET "sortOrder" = 30, "semantic" = 'open', "probability" = 35, "isActive" = true
WHERE "type" = 'opportunity' AND "name" IN ('Technical Review', 'Technical Discussion');

UPDATE "status_definitions" SET "sortOrder" = 40, "semantic" = 'open', "probability" = 55, "isActive" = true
WHERE "type" = 'opportunity' AND "name" = 'Quotation Sent';

UPDATE "status_definitions" SET "sortOrder" = 50, "semantic" = 'open', "probability" = 75, "isActive" = true
WHERE "type" = 'opportunity' AND "name" = 'Negotiation';

UPDATE "status_definitions" SET "sortOrder" = 60, "semantic" = 'won', "probability" = 100, "isActive" = true
WHERE "type" = 'opportunity' AND "name" = 'Won';

UPDATE "status_definitions" SET "sortOrder" = 70, "semantic" = 'lost', "probability" = 0, "isActive" = true
WHERE "type" = 'opportunity' AND "name" = 'Lost';

UPDATE "status_definitions" SET "sortOrder" = 80, "semantic" = 'on_hold', "probability" = 25, "isActive" = true
WHERE "type" = 'opportunity' AND "name" = 'On Hold';

UPDATE "status_definitions" SET "sortOrder" = 90, "semantic" = 'nurture', "probability" = 15, "isActive" = true
WHERE "type" = 'opportunity' AND "name" = 'Nurture';

-- Seed "Technical Review" into branches that only had legacy stages
INSERT INTO "status_definitions" ("id", "branch_id", "name", "type", "semantic", "probability", "sortOrder", "isActive", "updated_at")
SELECT
  'st_opp_tech_rev_' || b."id",
  b."id",
  'Technical Review',
  'opportunity',
  'open',
  35,
  30,
  true,
  CURRENT_TIMESTAMP
FROM "branches" b
WHERE NOT EXISTS (
  SELECT 1 FROM "status_definitions" s
  WHERE s."branch_id" = b."id" AND s."type" = 'opportunity' AND s."name" = 'Technical Review'
);

-- Deactivate redundant Accreditation / duplicate stages from Opportunity when unused by live Opportunities
UPDATE "status_definitions" s
SET "isActive" = false,
    "sortOrder" = CASE s."name"
      WHEN 'Documents Submitted' THEN 910
      WHEN 'Under Review' THEN 920
      WHEN 'Accredited' THEN 930
      WHEN 'Rejected' THEN 940
      WHEN 'Technical Discussion' THEN 950
      WHEN 'Proposal Sent' THEN 960
      WHEN 'Confirmed' THEN 970
      WHEN 'Inactive' THEN 980
      ELSE s."sortOrder"
    END
WHERE s."type" = 'opportunity'
  AND s."name" IN (
    'Documents Submitted', 'Under Review', 'Accredited', 'Rejected',
    'Technical Discussion', 'Proposal Sent', 'Confirmed', 'Inactive'
  )
  AND NOT EXISTS (
    SELECT 1 FROM "opportunities" o
    WHERE o."branch_id" = s."branch_id"
      AND o."deleted_at" IS NULL
      AND o."status" = s."name"
  );

-- 5. Ensure Lead inquiry stages keep explicit ascending sort orders
UPDATE "status_definitions" SET "sortOrder" = 10, "semantic" = 'open', "probability" = 10 WHERE "type" = 'lead' AND "name" = 'New';
UPDATE "status_definitions" SET "sortOrder" = 20, "semantic" = 'open', "probability" = 30 WHERE "type" = 'lead' AND "name" = 'Contacted';
UPDATE "status_definitions" SET "sortOrder" = 30, "semantic" = 'open', "probability" = 60 WHERE "type" = 'lead' AND "name" = 'Qualified';
UPDATE "status_definitions" SET "sortOrder" = 40, "semantic" = 'disqualified', "probability" = 0 WHERE "type" = 'lead' AND "name" = 'Disqualified';
UPDATE "status_definitions" SET "sortOrder" = 50, "semantic" = 'converted', "probability" = 100 WHERE "type" = 'lead' AND "name" = 'Converted';
