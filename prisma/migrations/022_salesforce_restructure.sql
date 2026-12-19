-- Salesforce-style restructure (Release B):
--   * Promote Accreditation to a first-class record linked to Company,
--     Activity and Document, migrating legacy Company accreditation fields and
--     legacy ACCREDITATION opportunity rows.
--   * Remove the email subsystem models/fields/capabilities (no DDL for data
--     reset here; see 023_reset_business_data.sql).
--   * Remove ACCREDITATION from LeadType because it is no longer an
--     Opportunity type.
--
-- Additive / idempotent and safe to re-run after the migration ledger has
-- advanced (guards check for legacy columns/enum labels before using them).

-- ---------------------------------------------------------------------------
-- 1. First-class Accreditation records
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "accreditations" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "status" "AccreditationStatus" NOT NULL DEFAULT 'NOT_STARTED',
  "submitted_at" TIMESTAMP(3),
  "decision_at" TIMESTAMP(3),
  "notes" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "accreditations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "accreditations_branch_id_idx" ON "accreditations"("branch_id");
CREATE INDEX IF NOT EXISTS "accreditations_branch_id_deleted_at_idx" ON "accreditations"("branch_id", "deleted_at");
CREATE INDEX IF NOT EXISTS "accreditations_branch_id_status_idx" ON "accreditations"("branch_id", "status");
CREATE INDEX IF NOT EXISTS "accreditations_company_id_idx" ON "accreditations"("company_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'accreditations_branch_id_fkey' AND conrelid = '"accreditations"'::regclass
  ) THEN
    ALTER TABLE "accreditations"
      ADD CONSTRAINT "accreditations_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'accreditations_company_id_fkey' AND conrelid = '"accreditations"'::regclass
  ) THEN
    ALTER TABLE "accreditations"
      ADD CONSTRAINT "accreditations_company_id_fkey"
      FOREIGN KEY ("company_id") REFERENCES "companies"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "activities"
  ADD COLUMN IF NOT EXISTS "accreditation_id" TEXT;
ALTER TABLE "documents"
  ADD COLUMN IF NOT EXISTS "accreditation_id" TEXT;

CREATE INDEX IF NOT EXISTS "activities_accreditation_id_idx" ON "activities"("accreditation_id");
CREATE INDEX IF NOT EXISTS "documents_accreditation_id_idx" ON "documents"("accreditation_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'activities_accreditation_id_fkey' AND conrelid = '"activities"'::regclass
  ) THEN
    ALTER TABLE "activities"
      ADD CONSTRAINT "activities_accreditation_id_fkey"
      FOREIGN KEY ("accreditation_id") REFERENCES "accreditations"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'documents_accreditation_id_fkey' AND conrelid = '"documents"'::regclass
  ) THEN
    ALTER TABLE "documents"
      ADD CONSTRAINT "documents_accreditation_id_fkey"
      FOREIGN KEY ("accreditation_id") REFERENCES "accreditations"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 1a. Legacy Company accreditation state -> Accreditation record. Deterministic
-- ids make this repeatable; only companies that had non-default accreditation
-- data receive a migrated record.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'companies' AND column_name = 'accreditation_status'
  ) THEN
    INSERT INTO "accreditations"
      ("id", "branch_id", "company_id", "status", "submitted_at", "decision_at", "created_at", "updated_at")
    SELECT
      'acc_co_' || md5(c."id"),
      c."branch_id",
      c."id",
      c."accreditation_status",
      c."accreditation_submitted_at",
      c."accreditation_decision_at",
      COALESCE(c."accreditation_submitted_at", c."accreditation_decision_at", c."created_at"),
      GREATEST(c."updated_at", CURRENT_TIMESTAMP)
    FROM "companies" c
    WHERE c."accreditation_status" <> 'NOT_STARTED'
       OR c."accreditation_submitted_at" IS NOT NULL
       OR c."accreditation_decision_at" IS NOT NULL
    ON CONFLICT ("id") DO NOTHING;
  END IF;
END $$;

-- 1b. Legacy ACCREDITATION opportunities -> Accreditation records, then move
-- their activity/document links before removing the opportunity rows. An
-- opportunity without a company cannot become an Accreditation record; it is
-- retained as a normal opportunity so no business row is silently lost.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'LeadType' AND e.enumlabel = 'ACCREDITATION'
  ) THEN
    INSERT INTO "accreditations"
      ("id", "branch_id", "company_id", "status", "submitted_at", "decision_at", "notes", "created_at", "updated_at")
    SELECT
      'acc_opp_' || md5(o."id"),
      o."branch_id",
      o."company_id",
      CASE lower(trim(o."status"))
        WHEN 'accredited' THEN 'ACCREDITED'::"AccreditationStatus"
        WHEN 'won' THEN 'ACCREDITED'::"AccreditationStatus"
        WHEN 'approved' THEN 'ACCREDITED'::"AccreditationStatus"
        WHEN 'rejected' THEN 'REJECTED'::"AccreditationStatus"
        WHEN 'lost' THEN 'REJECTED'::"AccreditationStatus"
        WHEN 'under review' THEN 'UNDER_REVIEW'::"AccreditationStatus"
        WHEN 'documents submitted' THEN 'DOCUMENTS_SUBMITTED'::"AccreditationStatus"
        ELSE 'NOT_STARTED'::"AccreditationStatus"
      END,
      CASE
        WHEN lower(trim(o."status")) IN ('documents submitted', 'under review', 'accredited', 'won', 'approved', 'rejected', 'lost')
          THEN o."date_added"
        ELSE NULL
      END,
      CASE
        WHEN lower(trim(o."status")) IN ('accredited', 'won', 'approved', 'rejected', 'lost')
          THEN COALESCE(o."outcome_recorded_at", o."close_date", o."updated_at")
        ELSE NULL
      END,
      o."notes",
      o."date_added",
      o."updated_at"
    FROM "opportunities" o
    WHERE o."type"::text = 'ACCREDITATION' AND o."company_id" IS NOT NULL
    ON CONFLICT ("id") DO NOTHING;

    UPDATE "activities" a
    SET "accreditation_id" = 'acc_opp_' || md5(a."opportunity_id"),
        "opportunity_id" = NULL
    WHERE a."opportunity_id" IN (
      SELECT o."id" FROM "opportunities" o
      WHERE o."type"::text = 'ACCREDITATION' AND o."company_id" IS NOT NULL
    );

    UPDATE "documents" d
    SET "accreditation_id" = 'acc_opp_' || md5(d."opportunity_id"),
        "opportunity_id" = NULL
    WHERE d."opportunity_id" IN (
      SELECT o."id" FROM "opportunities" o
      WHERE o."type"::text = 'ACCREDITATION' AND o."company_id" IS NOT NULL
    );

    DELETE FROM "opportunities" o
    WHERE o."type"::text = 'ACCREDITATION' AND o."company_id" IS NOT NULL;

    -- Unlinked legacy rows stay as opportunities.
    UPDATE "opportunities"
    SET "type" = 'PROJECT_BID'
    WHERE "type"::text = 'ACCREDITATION';
  END IF;

  -- Old inquiry rows also used the enum label; keep them as project bids.
  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'LeadType' AND e.enumlabel = 'ACCREDITATION'
  ) THEN
    UPDATE "leads" SET "type" = 'PROJECT_BID' WHERE "type"::text = 'ACCREDITATION';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Remove legacy Company accreditation and outreach fields
-- ---------------------------------------------------------------------------
DROP INDEX IF EXISTS "companies_branch_id_outreach_status_idx";
ALTER TABLE "companies"
  DROP COLUMN IF EXISTS "accreditation_status",
  DROP COLUMN IF EXISTS "accreditation_submitted_at",
  DROP COLUMN IF EXISTS "accreditation_decision_at",
  DROP COLUMN IF EXISTS "outreach_status",
  DROP COLUMN IF EXISTS "last_emailed_at",
  DROP COLUMN IF EXISTS "last_replied_at";

-- ---------------------------------------------------------------------------
-- 3. Remove Contact opt-out and User signature email fields
-- ---------------------------------------------------------------------------
ALTER TABLE "contacts"
  DROP COLUMN IF EXISTS "email_opt_out",
  DROP COLUMN IF EXISTS "email_opt_out_at";
ALTER TABLE "users"
  DROP COLUMN IF EXISTS "signature_email";

-- ---------------------------------------------------------------------------
-- 4. Remove email subsystem tables/enum and stale capabilities
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS "email_logs" CASCADE;
DROP TABLE IF EXISTS "email_templates" CASCADE;
DROP TYPE IF EXISTS "EmailStatus";

DELETE FROM "permission_set_capabilities"
WHERE "capability" IN ('mailbox.shared', 'emails.purge', 'emails.manage');

-- ---------------------------------------------------------------------------
-- 5. LeadType no longer includes ACCREDITATION
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'LeadType' AND e.enumlabel = 'ACCREDITATION'
  ) THEN
    ALTER TABLE "leads" ALTER COLUMN "type" DROP DEFAULT;
    ALTER TABLE "opportunities" ALTER COLUMN "type" DROP DEFAULT;
    ALTER TYPE "LeadType" RENAME TO "LeadType_legacy";
    CREATE TYPE "LeadType" AS ENUM ('PROJECT_BID', 'DESIGN_PARTNERSHIP');
    ALTER TABLE "leads"
      ALTER COLUMN "type" TYPE "LeadType" USING ("type"::text::"LeadType");
    ALTER TABLE "opportunities"
      ALTER COLUMN "type" TYPE "LeadType" USING ("type"::text::"LeadType");
    ALTER TABLE "leads" ALTER COLUMN "type" SET DEFAULT 'PROJECT_BID'::"LeadType";
    ALTER TABLE "opportunities" ALTER COLUMN "type" SET DEFAULT 'PROJECT_BID'::"LeadType";
    DROP TYPE "LeadType_legacy";
  END IF;
END $$;
