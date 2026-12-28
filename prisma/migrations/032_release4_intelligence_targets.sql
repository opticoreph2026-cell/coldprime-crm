-- Release 4 (Phases 11, 12 & 13): Workflow Automations, Custom Fields,
-- Report Builder, and Sales Targets / Quotas.
-- Additive and idempotent.

CREATE TABLE IF NOT EXISTS "workflow_rules" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  "trigger_event" TEXT NOT NULL,
  "condition_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "action_type" TEXT NOT NULL,
  "action_config" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "last_triggered_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "workflow_rules_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "workflow_rules_branch_id_entity_is_active_idx" ON "workflow_rules"("branch_id", "entity", "is_active");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workflow_rules_branch_id_fkey') THEN
    ALTER TABLE "workflow_rules" ADD CONSTRAINT "workflow_rules_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "custom_field_definitions" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  "field_key" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "field_type" TEXT NOT NULL DEFAULT 'text',
  "options" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "required" BOOLEAN NOT NULL DEFAULT false,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "custom_field_definitions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "custom_field_definitions_branch_id_entity_field_key_key" ON "custom_field_definitions"("branch_id", "entity", "field_key");
CREATE INDEX IF NOT EXISTS "custom_field_definitions_branch_id_entity_is_active_idx" ON "custom_field_definitions"("branch_id", "entity", "is_active");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'custom_field_definitions_branch_id_fkey') THEN
    ALTER TABLE "custom_field_definitions" ADD CONSTRAINT "custom_field_definitions_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "custom_field_values" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  "record_id" TEXT NOT NULL,
  "values" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "custom_field_values_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "custom_field_values_entity_record_id_key" ON "custom_field_values"("entity", "record_id");
CREATE INDEX IF NOT EXISTS "custom_field_values_branch_id_entity_idx" ON "custom_field_values"("branch_id", "entity");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'custom_field_values_branch_id_fkey') THEN
    ALTER TABLE "custom_field_values" ADD CONSTRAINT "custom_field_values_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "custom_reports" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "created_by_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  "group_by" TEXT,
  "metric" TEXT NOT NULL DEFAULT 'count',
  "filters" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "columns" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "is_shared" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "custom_reports_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "custom_reports_branch_id_entity_idx" ON "custom_reports"("branch_id", "entity");
CREATE INDEX IF NOT EXISTS "custom_reports_created_by_id_idx" ON "custom_reports"("created_by_id");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'custom_reports_branch_id_fkey') THEN
    ALTER TABLE "custom_reports" ADD CONSTRAINT "custom_reports_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'custom_reports_created_by_id_fkey') THEN
    ALTER TABLE "custom_reports" ADD CONSTRAINT "custom_reports_created_by_id_fkey"
      FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "sales_targets" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "user_id" TEXT,
  "period_type" TEXT NOT NULL DEFAULT 'MONTHLY',
  "period_key" TEXT NOT NULL,
  "revenue_target" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "collected_target" DECIMAL(14, 2) NOT NULL DEFAULT 0,
  "won_count_target" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sales_targets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "sales_targets_branch_id_period_type_period_key_user_id_key" ON "sales_targets"("branch_id", "period_type", "period_key", "user_id");
CREATE INDEX IF NOT EXISTS "sales_targets_branch_id_period_key_idx" ON "sales_targets"("branch_id", "period_key");
CREATE INDEX IF NOT EXISTS "sales_targets_user_id_idx" ON "sales_targets"("user_id");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_targets_branch_id_fkey') THEN
    ALTER TABLE "sales_targets" ADD CONSTRAINT "sales_targets_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_targets_user_id_fkey') THEN
    ALTER TABLE "sales_targets" ADD CONSTRAINT "sales_targets_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
