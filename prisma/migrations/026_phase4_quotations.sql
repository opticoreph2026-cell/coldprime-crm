-- Phase 4: Quotation Builder, Revisions, Option Groups, and BOQ Lines.
-- Additive and idempotent.

CREATE TABLE IF NOT EXISTS "quotations" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "opportunity_id" TEXT,
  "company_id" TEXT,
  "owner_id" TEXT,
  "quote_number" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "vat_display_mode" TEXT NOT NULL DEFAULT 'exclusive',
  "valid_until" TIMESTAMP(3),
  "current_revision_number" INTEGER NOT NULL DEFAULT 1,
  "notes" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "quotations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "quotations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "quotations_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "quotations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "quotations_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "quotations_quote_number_key" ON "quotations"("quote_number");
CREATE INDEX IF NOT EXISTS "quotations_branch_id_deleted_at_idx" ON "quotations"("branch_id", "deleted_at");
CREATE INDEX IF NOT EXISTS "quotations_opportunity_id_idx" ON "quotations"("opportunity_id");
CREATE INDEX IF NOT EXISTS "quotations_company_id_idx" ON "quotations"("company_id");
CREATE INDEX IF NOT EXISTS "quotations_owner_id_idx" ON "quotations"("owner_id");

CREATE TABLE IF NOT EXISTS "quotation_revisions" (
  "id" TEXT NOT NULL,
  "quotation_id" TEXT NOT NULL,
  "revision_number" INTEGER NOT NULL,
  "label" TEXT,
  "is_frozen" BOOLEAN NOT NULL DEFAULT false,
  "pricing_profile" JSONB NOT NULL DEFAULT '{}',
  "totals" JSONB NOT NULL DEFAULT '{}',
  "net_exclusive" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "vat_amount" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "discount_amount" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "gross_inclusive" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "internal_cost" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "margin_amount" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "engine_version" TEXT NOT NULL DEFAULT '3a.1.0',
  "profile_hash" TEXT,
  "lint_warnings" INTEGER NOT NULL DEFAULT 0,
  "lint_errors" INTEGER NOT NULL DEFAULT 0,
  "created_by_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "quotation_revisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "quotation_revisions_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "quotation_revisions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "quotation_revisions_quotation_id_revision_number_key" ON "quotation_revisions"("quotation_id", "revision_number");
CREATE INDEX IF NOT EXISTS "quotation_revisions_created_by_id_idx" ON "quotation_revisions"("created_by_id");

CREATE TABLE IF NOT EXISTS "quotation_option_groups" (
  "id" TEXT NOT NULL,
  "revision_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "is_selected" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "quotation_option_groups_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "quotation_option_groups_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "quotation_revisions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "quotation_option_groups_revision_id_sort_order_idx" ON "quotation_option_groups"("revision_id", "sort_order");

CREATE TABLE IF NOT EXISTS "quotation_lines" (
  "id" TEXT NOT NULL,
  "revision_id" TEXT NOT NULL,
  "option_group_id" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "section" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "subcategory" TEXT,
  "area" TEXT,
  "description" TEXT NOT NULL,
  "quantity" DECIMAL(14, 4) NOT NULL,
  "unit" TEXT NOT NULL,
  "equipment_type" TEXT,
  "internal_material_unit_cost" DECIMAL(12, 2) NOT NULL,
  "internal_labor_unit_cost" DECIMAL(12, 2) NOT NULL,
  "supplier" TEXT,
  "lead_time_days" INTEGER,
  "item_master_id" TEXT,
  "vendor_id" TEXT,
  "brand" TEXT,
  "price_book_entry_id" TEXT,
  "material_markup_bps_override" INTEGER,
  "labor_markup_bps_override" INTEGER,
  "client_unit_price" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "client_line_total" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "internal_line_total" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "quotation_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "quotation_lines_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "quotation_revisions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "quotation_lines_option_group_id_fkey" FOREIGN KEY ("option_group_id") REFERENCES "quotation_option_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "quotation_lines_item_master_id_fkey" FOREIGN KEY ("item_master_id") REFERENCES "item_master"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "quotation_lines_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "quotation_lines_price_book_entry_id_fkey" FOREIGN KEY ("price_book_entry_id") REFERENCES "price_book_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "quotation_lines_revision_id_sort_order_idx" ON "quotation_lines"("revision_id", "sort_order");
CREATE INDEX IF NOT EXISTS "quotation_lines_option_group_id_idx" ON "quotation_lines"("option_group_id");
CREATE INDEX IF NOT EXISTS "quotation_lines_item_master_id_idx" ON "quotation_lines"("item_master_id");
CREATE INDEX IF NOT EXISTS "quotation_lines_vendor_id_idx" ON "quotation_lines"("vendor_id");
CREATE INDEX IF NOT EXISTS "quotation_lines_price_book_entry_id_idx" ON "quotation_lines"("price_book_entry_id");
