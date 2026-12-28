-- Phase 5: Setup Branch Identity / Terms & Conditions / Approval Thresholds,
-- Client Proposal PDF terms snapshots, Customer PO capture, and Approval Requests.
-- Additive and idempotent.

-- 1. Branch profiles (blank PCAB, TIN, SEC, and Terms & Conditions by default;
--    editable branch identity and approval threshold numbers provided).
CREATE TABLE IF NOT EXISTS "branch_profiles" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "letterhead_name" TEXT,
  "address" TEXT,
  "city" TEXT,
  "phone" TEXT,
  "email" TEXT,
  "website" TEXT,
  "vat_tin" TEXT,
  "pcab_license" TEXT,
  "sec_reg" TEXT,
  "bank_name" TEXT,
  "bank_account_name" TEXT,
  "bank_account_number" TEXT,
  "signatory_name" TEXT,
  "signatory_title" TEXT,
  "terms_title" TEXT,
  "terms_items" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "discount_approval_enabled" BOOLEAN NOT NULL DEFAULT false,
  "max_auto_discount_bps" INTEGER NOT NULL DEFAULT 2500,
  "min_auto_margin_bps" INTEGER NOT NULL DEFAULT 1500,
  "po_approval_threshold" DECIMAL(14, 2) NOT NULL DEFAULT 500000,
  "approver_role" TEXT NOT NULL DEFAULT 'HEAD_ADMIN',
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "branch_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "branch_profiles_branch_id_key" ON "branch_profiles"("branch_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'branch_profiles_branch_id_fkey') THEN
    ALTER TABLE "branch_profiles"
      ADD CONSTRAINT "branch_profiles_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Seed editable defaults per branch leaving PCAB, TIN, SEC, and T&Cs blank.
INSERT INTO "branch_profiles" (
  "id",
  "branch_id",
  "letterhead_name",
  "city",
  "terms_title",
  "terms_items",
  "discount_approval_enabled",
  "max_auto_discount_bps",
  "min_auto_margin_bps",
  "po_approval_threshold",
  "approver_role"
)
SELECT
  'bp_' || b."id",
  b."id",
  'Coldprime HVAC & IAQ Solutions (' || b."name" || ')',
  b."name",
  'Terms and Conditions',
  '[]'::jsonb,
  false,
  2500,
  1500,
  500000,
  'HEAD_ADMIN'
FROM "branches" b
WHERE NOT EXISTS (
  SELECT 1 FROM "branch_profiles" bp WHERE bp."branch_id" = b."id"
);

-- 2. Approval requests table
CREATE TABLE IF NOT EXISTS "approval_requests" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "quotation_id" TEXT,
  "type" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "requested_by_id" TEXT NOT NULL,
  "approver_id" TEXT,
  "reason" TEXT NOT NULL,
  "metrics" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "decision_notes" TEXT,
  "decided_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "approval_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "approval_requests_branch_id_status_idx" ON "approval_requests"("branch_id", "status");
CREATE INDEX IF NOT EXISTS "approval_requests_quotation_id_idx" ON "approval_requests"("quotation_id");
CREATE INDEX IF NOT EXISTS "approval_requests_requested_by_id_idx" ON "approval_requests"("requested_by_id");
CREATE INDEX IF NOT EXISTS "approval_requests_approver_id_idx" ON "approval_requests"("approver_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'approval_requests_branch_id_fkey') THEN
    ALTER TABLE "approval_requests"
      ADD CONSTRAINT "approval_requests_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'approval_requests_quotation_id_fkey') THEN
    ALTER TABLE "approval_requests"
      ADD CONSTRAINT "approval_requests_quotation_id_fkey"
      FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'approval_requests_requested_by_id_fkey') THEN
    ALTER TABLE "approval_requests"
      ADD CONSTRAINT "approval_requests_requested_by_id_fkey"
      FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'approval_requests_approver_id_fkey') THEN
    ALTER TABLE "approval_requests"
      ADD CONSTRAINT "approval_requests_approver_id_fkey"
      FOREIGN KEY ("approver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 3. Quotation approval & Customer PO metadata + Revision Terms snapshot
ALTER TABLE "quotations"
  ADD COLUMN IF NOT EXISTS "approved_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "approved_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "customer_po_number" TEXT,
  ADD COLUMN IF NOT EXISTS "customer_po_date" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "customer_po_notes" TEXT;

CREATE INDEX IF NOT EXISTS "quotations_approved_by_id_idx" ON "quotations"("approved_by_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'quotations_approved_by_id_fkey') THEN
    ALTER TABLE "quotations"
      ADD CONSTRAINT "quotations_approved_by_id_fkey"
      FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "quotation_revisions"
  ADD COLUMN IF NOT EXISTS "terms_snapshot" JSONB;
