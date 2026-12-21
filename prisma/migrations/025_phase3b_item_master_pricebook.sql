-- Phase 3b: Item Master and Multi-Vendor Price Book history (cost-restricted).
-- Additive and idempotent.

CREATE TABLE IF NOT EXISTS "item_master" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "sku" TEXT,
  "name" TEXT NOT NULL,
  "category" TEXT,
  "subcategory" TEXT,
  "brand" TEXT,
  "model" TEXT,
  "unit" TEXT,
  "equipment_type" TEXT,
  "default_material_cost" DECIMAL(12, 2),
  "default_labor_cost" DECIMAL(12, 2),
  "default_lead_time_days" INTEGER,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "notes" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "item_master_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "item_master_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "item_master_branch_id_deleted_at_idx" ON "item_master"("branch_id", "deleted_at");
CREATE INDEX IF NOT EXISTS "item_master_branch_id_category_idx" ON "item_master"("branch_id", "category");
CREATE INDEX IF NOT EXISTS "item_master_sku_idx" ON "item_master"("sku");

CREATE TABLE IF NOT EXISTS "price_book_entries" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "item_master_id" TEXT NOT NULL,
  "vendor_id" TEXT,
  "brand" TEXT,
  "equipment_type" TEXT,
  "net_unit_price" DECIMAL(12, 2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'PHP',
  "vendor_discount_bps" INTEGER,
  "client_discount_bps" INTEGER,
  "effective_from" TIMESTAMP(3),
  "effective_to" TIMESTAMP(3),
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "price_book_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "price_book_entries_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "price_book_entries_item_master_id_fkey" FOREIGN KEY ("item_master_id") REFERENCES "item_master"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "price_book_entries_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "price_book_entries_branch_id_is_active_idx" ON "price_book_entries"("branch_id", "is_active");
CREATE INDEX IF NOT EXISTS "price_book_entries_item_master_id_idx" ON "price_book_entries"("item_master_id");
CREATE INDEX IF NOT EXISTS "price_book_entries_vendor_id_idx" ON "price_book_entries"("vendor_id");
