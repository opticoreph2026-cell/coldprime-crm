-- Phase 6: Billing Milestones, Invoices, Collections, BIR Form 2307 CWT,
-- and per-branch e-Invoicing / Withholding Agent flags (default OFF per C-5 / I-8).
-- Additive and idempotent.

-- 1. E-invoicing and Withholding agent toggles on branch_profiles (default false)
ALTER TABLE "branch_profiles"
  ADD COLUMN IF NOT EXISTS "e_invoicing_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "withholding_agent_enabled" BOOLEAN NOT NULL DEFAULT false;

-- 2. Invoice sequence key (inv:SI -> SI00001+)
INSERT INTO "document_sequences" ("id", "key", "branch_id", "prefix", "last_number", "pad_width", "description")
SELECT
  'seq_inv_si',
  'inv:SI',
  NULL,
  'SI',
  0,
  5,
  'Shared Coldprime sales invoice number series (SI00001+)'
WHERE NOT EXISTS (
  SELECT 1 FROM "document_sequences" WHERE "key" = 'inv:SI'
);

-- 3. Billing Milestones
CREATE TABLE IF NOT EXISTS "billing_milestones" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "quotation_id" TEXT,
  "name" TEXT NOT NULL,
  "percentage" DECIMAL(6, 2),
  "amount" DECIMAL(14, 2) NOT NULL,
  "due_date" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'PLANNED',
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "billing_milestones_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "billing_milestones_branch_id_idx" ON "billing_milestones"("branch_id");
CREATE INDEX IF NOT EXISTS "billing_milestones_project_id_idx" ON "billing_milestones"("project_id");
CREATE INDEX IF NOT EXISTS "billing_milestones_quotation_id_idx" ON "billing_milestones"("quotation_id");
CREATE INDEX IF NOT EXISTS "billing_milestones_status_idx" ON "billing_milestones"("status");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'billing_milestones_branch_id_fkey') THEN
    ALTER TABLE "billing_milestones" ADD CONSTRAINT "billing_milestones_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'billing_milestones_project_id_fkey') THEN
    ALTER TABLE "billing_milestones" ADD CONSTRAINT "billing_milestones_project_id_fkey"
      FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'billing_milestones_quotation_id_fkey') THEN
    ALTER TABLE "billing_milestones" ADD CONSTRAINT "billing_milestones_quotation_id_fkey"
      FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 4. Invoices
CREATE TABLE IF NOT EXISTS "invoices" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "milestone_id" TEXT,
  "invoice_number" TEXT NOT NULL,
  "invoice_type" TEXT NOT NULL DEFAULT 'SALES_INVOICE',
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "issue_date" TIMESTAMP(3) NOT NULL,
  "due_date" TIMESTAMP(3),
  "subtotal_net" DECIMAL(14, 2) NOT NULL,
  "vat_amount" DECIMAL(14, 2) NOT NULL,
  "gross_amount" DECIMAL(14, 2) NOT NULL,
  "cwt_expected" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "amount_collected" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "cwt_collected" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "e_invoice_status" TEXT NOT NULL DEFAULT 'NOT_APPLICABLE',
  "e_invoice_ref" TEXT,
  "e_invoice_transmitted_at" TIMESTAMP(3),
  "notes" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "invoices_invoice_number_key" ON "invoices"("invoice_number");
CREATE INDEX IF NOT EXISTS "invoices_branch_id_deleted_at_idx" ON "invoices"("branch_id", "deleted_at");
CREATE INDEX IF NOT EXISTS "invoices_project_id_idx" ON "invoices"("project_id");
CREATE INDEX IF NOT EXISTS "invoices_company_id_idx" ON "invoices"("company_id");
CREATE INDEX IF NOT EXISTS "invoices_milestone_id_idx" ON "invoices"("milestone_id");
CREATE INDEX IF NOT EXISTS "invoices_status_idx" ON "invoices"("status");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invoices_branch_id_fkey') THEN
    ALTER TABLE "invoices" ADD CONSTRAINT "invoices_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invoices_project_id_fkey') THEN
    ALTER TABLE "invoices" ADD CONSTRAINT "invoices_project_id_fkey"
      FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invoices_company_id_fkey') THEN
    ALTER TABLE "invoices" ADD CONSTRAINT "invoices_company_id_fkey"
      FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invoices_milestone_id_fkey') THEN
    ALTER TABLE "invoices" ADD CONSTRAINT "invoices_milestone_id_fkey"
      FOREIGN KEY ("milestone_id") REFERENCES "billing_milestones"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 5. Collection Receipts
CREATE TABLE IF NOT EXISTS "collection_receipts" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "invoice_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "receipt_number" TEXT NOT NULL,
  "payment_method" TEXT NOT NULL,
  "reference_no" TEXT,
  "amount_paid" DECIMAL(14, 2) NOT NULL,
  "collected_date" TIMESTAMP(3) NOT NULL,
  "recorded_by_id" TEXT,
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "collection_receipts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "collection_receipts_branch_id_idx" ON "collection_receipts"("branch_id");
CREATE INDEX IF NOT EXISTS "collection_receipts_invoice_id_idx" ON "collection_receipts"("invoice_id");
CREATE INDEX IF NOT EXISTS "collection_receipts_project_id_idx" ON "collection_receipts"("project_id");
CREATE INDEX IF NOT EXISTS "collection_receipts_company_id_idx" ON "collection_receipts"("company_id");
CREATE INDEX IF NOT EXISTS "collection_receipts_recorded_by_id_idx" ON "collection_receipts"("recorded_by_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'collection_receipts_branch_id_fkey') THEN
    ALTER TABLE "collection_receipts" ADD CONSTRAINT "collection_receipts_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'collection_receipts_invoice_id_fkey') THEN
    ALTER TABLE "collection_receipts" ADD CONSTRAINT "collection_receipts_invoice_id_fkey"
      FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'collection_receipts_project_id_fkey') THEN
    ALTER TABLE "collection_receipts" ADD CONSTRAINT "collection_receipts_project_id_fkey"
      FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'collection_receipts_company_id_fkey') THEN
    ALTER TABLE "collection_receipts" ADD CONSTRAINT "collection_receipts_company_id_fkey"
      FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'collection_receipts_recorded_by_id_fkey') THEN
    ALTER TABLE "collection_receipts" ADD CONSTRAINT "collection_receipts_recorded_by_id_fkey"
      FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 6. BIR Form 2307 Creditable Withholding Tax Records
CREATE TABLE IF NOT EXISTS "withholding_tax_records" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "invoice_id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "certificate_number" TEXT,
  "atc_code" TEXT NOT NULL DEFAULT 'WC120',
  "rate_bps" INTEGER NOT NULL DEFAULT 200,
  "tax_base" DECIMAL(14, 2) NOT NULL,
  "tax_withheld" DECIMAL(14, 2) NOT NULL,
  "period_from" TIMESTAMP(3),
  "period_to" TIMESTAMP(3),
  "received_date" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "withholding_tax_records_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "withholding_tax_records_branch_id_idx" ON "withholding_tax_records"("branch_id");
CREATE INDEX IF NOT EXISTS "withholding_tax_records_invoice_id_idx" ON "withholding_tax_records"("invoice_id");
CREATE INDEX IF NOT EXISTS "withholding_tax_records_company_id_idx" ON "withholding_tax_records"("company_id");
CREATE INDEX IF NOT EXISTS "withholding_tax_records_status_idx" ON "withholding_tax_records"("status");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'withholding_tax_records_branch_id_fkey') THEN
    ALTER TABLE "withholding_tax_records" ADD CONSTRAINT "withholding_tax_records_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'withholding_tax_records_invoice_id_fkey') THEN
    ALTER TABLE "withholding_tax_records" ADD CONSTRAINT "withholding_tax_records_invoice_id_fkey"
      FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'withholding_tax_records_company_id_fkey') THEN
    ALTER TABLE "withholding_tax_records" ADD CONSTRAINT "withholding_tax_records_company_id_fkey"
      FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
