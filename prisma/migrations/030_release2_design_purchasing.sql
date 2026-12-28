-- Release 2 (Phases 7 & 8): Design Engineering Requests & Equipment Schedules,
-- and Purchasing Purchase Orders & Receiving lines.
-- Additive and idempotent.

-- 1. Sequence keys for Design Requests (DES0001+) and Purchase Orders (PO00001+)
INSERT INTO "document_sequences" ("id", "key", "branch_id", "prefix", "last_number", "pad_width", "description")
SELECT 'seq_des_des', 'design:DES', NULL, 'DES', 0, 4, 'Design request sequence (DES0001+)'
WHERE NOT EXISTS (SELECT 1 FROM "document_sequences" WHERE "key" = 'design:DES');

INSERT INTO "document_sequences" ("id", "key", "branch_id", "prefix", "last_number", "pad_width", "description")
SELECT 'seq_po_po', 'po:PO', NULL, 'PO', 0, 5, 'Purchasing purchase order sequence (PO00001+)'
WHERE NOT EXISTS (SELECT 1 FROM "document_sequences" WHERE "key" = 'po:PO');

-- 2. Design Requests
CREATE TABLE IF NOT EXISTS "design_requests" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "request_number" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "opportunity_id" TEXT,
  "company_id" TEXT,
  "assignee_id" TEXT,
  "status" TEXT NOT NULL DEFAULT 'REQUESTED',
  "priority" TEXT NOT NULL DEFAULT 'Normal',
  "system_type" TEXT,
  "cooling_capacity_tr" DECIMAL(10, 2),
  "airflow_cfm" DECIMAL(12, 2),
  "area_sqm" DECIMAL(12, 2),
  "drawing_ref" TEXT,
  "due_date" TIMESTAMP(3),
  "value_engineering_notes" TEXT,
  "notes" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "design_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "design_requests_request_number_key" ON "design_requests"("request_number");
CREATE INDEX IF NOT EXISTS "design_requests_branch_id_deleted_at_idx" ON "design_requests"("branch_id", "deleted_at");
CREATE INDEX IF NOT EXISTS "design_requests_opportunity_id_idx" ON "design_requests"("opportunity_id");
CREATE INDEX IF NOT EXISTS "design_requests_company_id_idx" ON "design_requests"("company_id");
CREATE INDEX IF NOT EXISTS "design_requests_assignee_id_idx" ON "design_requests"("assignee_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'design_requests_branch_id_fkey') THEN
    ALTER TABLE "design_requests" ADD CONSTRAINT "design_requests_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'design_requests_opportunity_id_fkey') THEN
    ALTER TABLE "design_requests" ADD CONSTRAINT "design_requests_opportunity_id_fkey"
      FOREIGN KEY ("opportunity_id") REFERENCES "opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'design_requests_company_id_fkey') THEN
    ALTER TABLE "design_requests" ADD CONSTRAINT "design_requests_company_id_fkey"
      FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'design_requests_assignee_id_fkey') THEN
    ALTER TABLE "design_requests" ADD CONSTRAINT "design_requests_assignee_id_fkey"
      FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 3. Design Schedule Items
CREATE TABLE IF NOT EXISTS "design_schedule_items" (
  "id" TEXT NOT NULL,
  "design_request_id" TEXT NOT NULL,
  "tag_code" TEXT NOT NULL,
  "equipment_type" TEXT,
  "area" TEXT,
  "description" TEXT NOT NULL,
  "quantity" DECIMAL(12, 2) NOT NULL,
  "unit" TEXT NOT NULL DEFAULT 'unit',
  "cooling_capacity_tr" DECIMAL(10, 2),
  "airflow_cfm" DECIMAL(12, 2),
  "power_kw" DECIMAL(10, 2),
  "item_master_id" TEXT,
  "estimated_unit_cost" DECIMAL(12, 2),
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "design_schedule_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "design_schedule_items_design_request_id_sort_order_idx" ON "design_schedule_items"("design_request_id", "sort_order");
CREATE INDEX IF NOT EXISTS "design_schedule_items_item_master_id_idx" ON "design_schedule_items"("item_master_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'design_schedule_items_design_request_id_fkey') THEN
    ALTER TABLE "design_schedule_items" ADD CONSTRAINT "design_schedule_items_design_request_id_fkey"
      FOREIGN KEY ("design_request_id") REFERENCES "design_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'design_schedule_items_item_master_id_fkey') THEN
    ALTER TABLE "design_schedule_items" ADD CONSTRAINT "design_schedule_items_item_master_id_fkey"
      FOREIGN KEY ("item_master_id") REFERENCES "item_master"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 4. Purchase Orders
CREATE TABLE IF NOT EXISTS "purchase_orders" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "po_number" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "vendor_id" TEXT NOT NULL,
  "project_id" TEXT,
  "quotation_id" TEXT,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "issue_date" TIMESTAMP(3),
  "expected_delivery" TIMESTAMP(3),
  "subtotal_net" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "vat_amount" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "total_amount" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "payment_terms" TEXT,
  "approval_required" BOOLEAN NOT NULL DEFAULT false,
  "approved_by_id" TEXT,
  "approved_at" TIMESTAMP(3),
  "notes" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "purchase_orders_po_number_key" ON "purchase_orders"("po_number");
CREATE INDEX IF NOT EXISTS "purchase_orders_branch_id_deleted_at_idx" ON "purchase_orders"("branch_id", "deleted_at");
CREATE INDEX IF NOT EXISTS "purchase_orders_vendor_id_idx" ON "purchase_orders"("vendor_id");
CREATE INDEX IF NOT EXISTS "purchase_orders_project_id_idx" ON "purchase_orders"("project_id");
CREATE INDEX IF NOT EXISTS "purchase_orders_quotation_id_idx" ON "purchase_orders"("quotation_id");
CREATE INDEX IF NOT EXISTS "purchase_orders_approved_by_id_idx" ON "purchase_orders"("approved_by_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_branch_id_fkey') THEN
    ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_vendor_id_fkey') THEN
    ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_vendor_id_fkey"
      FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_project_id_fkey') THEN
    ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_project_id_fkey"
      FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_quotation_id_fkey') THEN
    ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_quotation_id_fkey"
      FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_approved_by_id_fkey') THEN
    ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_approved_by_id_fkey"
      FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 5. Purchase Order Lines
CREATE TABLE IF NOT EXISTS "purchase_order_lines" (
  "id" TEXT NOT NULL,
  "purchase_order_id" TEXT NOT NULL,
  "item_master_id" TEXT,
  "description" TEXT NOT NULL,
  "unit" TEXT NOT NULL DEFAULT 'unit',
  "qty_ordered" DECIMAL(12, 2) NOT NULL,
  "qty_received" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  "unit_cost" DECIMAL(12, 2) NOT NULL,
  "line_total" DECIMAL(14, 2) NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "purchase_order_lines_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "purchase_order_lines_purchase_order_id_sort_order_idx" ON "purchase_order_lines"("purchase_order_id", "sort_order");
CREATE INDEX IF NOT EXISTS "purchase_order_lines_item_master_id_idx" ON "purchase_order_lines"("item_master_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_order_lines_purchase_order_id_fkey') THEN
    ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_purchase_order_id_fkey"
      FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_order_lines_item_master_id_fkey') THEN
    ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_item_master_id_fkey"
      FOREIGN KEY ("item_master_id") REFERENCES "item_master"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
