-- Release 3 (Phases 9 & 10): Warehouses, Inventory, Stock Movements, Crew Schedules,
-- Service Tickets (srv:SRV), and Project WBS / Delivery Schedule Tasks.
-- Additive and idempotent.

INSERT INTO "document_sequences" ("id", "key", "branch_id", "prefix", "last_number", "pad_width", "description")
SELECT 'seq_srv_srv', 'srv:SRV', NULL, 'SRV', 0, 4, 'Service ticket sequence (SRV0001+)'
WHERE NOT EXISTS (SELECT 1 FROM "document_sequences" WHERE "key" = 'srv:SRV');

CREATE TABLE IF NOT EXISTS "warehouses" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "location" TEXT,
  "manager_name" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "warehouses_branch_id_code_key" ON "warehouses"("branch_id", "code");
CREATE INDEX IF NOT EXISTS "warehouses_branch_id_idx" ON "warehouses"("branch_id");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'warehouses_branch_id_fkey') THEN
    ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "inventory_items" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "warehouse_id" TEXT NOT NULL,
  "item_master_id" TEXT,
  "sku" TEXT,
  "name" TEXT NOT NULL,
  "category" TEXT,
  "unit" TEXT NOT NULL DEFAULT 'unit',
  "on_hand_qty" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  "reserved_qty" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  "reorder_point" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "inventory_items_branch_id_idx" ON "inventory_items"("branch_id");
CREATE INDEX IF NOT EXISTS "inventory_items_warehouse_id_idx" ON "inventory_items"("warehouse_id");
CREATE INDEX IF NOT EXISTS "inventory_items_item_master_id_idx" ON "inventory_items"("item_master_id");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_items_branch_id_fkey') THEN
    ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_items_warehouse_id_fkey') THEN
    ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_warehouse_id_fkey"
      FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_items_item_master_id_fkey') THEN
    ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_item_master_id_fkey"
      FOREIGN KEY ("item_master_id") REFERENCES "item_master"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "stock_movements" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "inventory_item_id" TEXT NOT NULL,
  "project_id" TEXT,
  "movement_type" TEXT NOT NULL,
  "quantity" DECIMAL(12, 2) NOT NULL,
  "reference_no" TEXT,
  "performed_by_id" TEXT,
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "stock_movements_branch_id_idx" ON "stock_movements"("branch_id");
CREATE INDEX IF NOT EXISTS "stock_movements_inventory_item_id_idx" ON "stock_movements"("inventory_item_id");
CREATE INDEX IF NOT EXISTS "stock_movements_project_id_idx" ON "stock_movements"("project_id");
CREATE INDEX IF NOT EXISTS "stock_movements_performed_by_id_idx" ON "stock_movements"("performed_by_id");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_movements_branch_id_fkey') THEN
    ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_movements_inventory_item_id_fkey') THEN
    ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_inventory_item_id_fkey"
      FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_movements_project_id_fkey') THEN
    ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_project_id_fkey"
      FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_movements_performed_by_id_fkey') THEN
    ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_performed_by_id_fkey"
      FOREIGN KEY ("performed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "crew_assignments" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "project_id" TEXT,
  "crew_name" TEXT NOT NULL,
  "lead_technician" TEXT NOT NULL,
  "members_count" INTEGER NOT NULL DEFAULT 2,
  "task_summary" TEXT NOT NULL,
  "start_date" TIMESTAMP(3) NOT NULL,
  "end_date" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "crew_assignments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "crew_assignments_branch_id_idx" ON "crew_assignments"("branch_id");
CREATE INDEX IF NOT EXISTS "crew_assignments_project_id_idx" ON "crew_assignments"("project_id");
CREATE INDEX IF NOT EXISTS "crew_assignments_status_idx" ON "crew_assignments"("status");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crew_assignments_branch_id_fkey') THEN
    ALTER TABLE "crew_assignments" ADD CONSTRAINT "crew_assignments_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crew_assignments_project_id_fkey') THEN
    ALTER TABLE "crew_assignments" ADD CONSTRAINT "crew_assignments_project_id_fkey"
      FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "service_tickets" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "ticket_number" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "project_id" TEXT,
  "title" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'PMS',
  "priority" TEXT NOT NULL DEFAULT 'Normal',
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "assigned_to" TEXT,
  "reported_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolved_at" TIMESTAMP(3),
  "resolution_notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "service_tickets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "service_tickets_ticket_number_key" ON "service_tickets"("ticket_number");
CREATE INDEX IF NOT EXISTS "service_tickets_branch_id_idx" ON "service_tickets"("branch_id");
CREATE INDEX IF NOT EXISTS "service_tickets_company_id_idx" ON "service_tickets"("company_id");
CREATE INDEX IF NOT EXISTS "service_tickets_project_id_idx" ON "service_tickets"("project_id");
CREATE INDEX IF NOT EXISTS "service_tickets_status_idx" ON "service_tickets"("status");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_tickets_branch_id_fkey') THEN
    ALTER TABLE "service_tickets" ADD CONSTRAINT "service_tickets_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_tickets_company_id_fkey') THEN
    ALTER TABLE "service_tickets" ADD CONSTRAINT "service_tickets_company_id_fkey"
      FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_tickets_project_id_fkey') THEN
    ALTER TABLE "service_tickets" ADD CONSTRAINT "service_tickets_project_id_fkey"
      FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "project_tasks" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "phase" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "start_date" TIMESTAMP(3),
  "due_date" TIMESTAMP(3),
  "progress_pct" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'NOT_STARTED',
  "assignee_id" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_tasks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "project_tasks_branch_id_idx" ON "project_tasks"("branch_id");
CREATE INDEX IF NOT EXISTS "project_tasks_project_id_sort_order_idx" ON "project_tasks"("project_id", "sort_order");
CREATE INDEX IF NOT EXISTS "project_tasks_assignee_id_idx" ON "project_tasks"("assignee_id");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_tasks_branch_id_fkey') THEN
    ALTER TABLE "project_tasks" ADD CONSTRAINT "project_tasks_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_tasks_project_id_fkey') THEN
    ALTER TABLE "project_tasks" ADD CONSTRAINT "project_tasks_project_id_fkey"
      FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_tasks_assignee_id_fkey') THEN
    ALTER TABLE "project_tasks" ADD CONSTRAINT "project_tasks_assignee_id_fkey"
      FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
