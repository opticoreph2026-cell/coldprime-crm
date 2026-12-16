-- Phase 1a: stackable permission sets (C-15).
-- Effective capabilities are resolved server-side as the union of the base
-- UserRole capabilities and every active assigned set. Capability names are
-- validated in lib/access.ts, so adding one is a code change, not a migration.
-- Additive and idempotent.
CREATE TABLE IF NOT EXISTS "permission_sets" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "permission_sets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "permission_sets_name_key" ON "permission_sets"("name");

CREATE TABLE IF NOT EXISTS "permission_set_capabilities" (
  "set_id" TEXT NOT NULL,
  "capability" TEXT NOT NULL,
  CONSTRAINT "permission_set_capabilities_pkey" PRIMARY KEY ("set_id", "capability"),
  CONSTRAINT "permission_set_capabilities_set_id_fkey" FOREIGN KEY ("set_id") REFERENCES "permission_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "permission_set_capabilities_capability_idx" ON "permission_set_capabilities"("capability");

CREATE TABLE IF NOT EXISTS "user_permission_sets" (
  "user_id" TEXT NOT NULL,
  "set_id" TEXT NOT NULL,
  CONSTRAINT "user_permission_sets_pkey" PRIMARY KEY ("user_id", "set_id"),
  CONSTRAINT "user_permission_sets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "user_permission_sets_set_id_fkey" FOREIGN KEY ("set_id") REFERENCES "permission_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "user_permission_sets_set_id_idx" ON "user_permission_sets"("set_id");
