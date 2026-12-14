-- Phase 1b: persisted SavedView table for cross-device ListView presets.
-- Additive and idempotent.
CREATE TABLE IF NOT EXISTS "saved_views" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "branch_id" TEXT,
  "list_key" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "filters" JSONB NOT NULL DEFAULT '{}',
  "sort_by" TEXT,
  "sort_dir" TEXT,
  "visible_columns" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "view_mode" TEXT NOT NULL DEFAULT 'table',
  "is_shared" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "saved_views_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "saved_views_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "saved_views_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "saved_views_list_key_user_id_idx" ON "saved_views"("list_key", "user_id");
CREATE INDEX IF NOT EXISTS "saved_views_branch_id_list_key_idx" ON "saved_views"("branch_id", "list_key");
