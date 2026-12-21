-- Phase 4 prerequisite bundle: Notification center + Opportunity temporary manual financials.
-- Additive and idempotent.

ALTER TABLE "opportunities"
  ADD COLUMN IF NOT EXISTS "manual_cogs" DECIMAL(12, 2),
  ADD COLUMN IF NOT EXISTS "manual_tax" DECIMAL(12, 2),
  ADD COLUMN IF NOT EXISTS "manual_discount" DECIMAL(12, 2);

CREATE TABLE IF NOT EXISTS "notifications" (
  "id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "recipient_id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "severity" TEXT NOT NULL DEFAULT 'info',
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "record_url" TEXT,
  "due_at" TIMESTAMP(3),
  "read_at" TIMESTAMP(3),
  "dedupe_key" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notifications_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "notifications_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "notifications_recipient_id_dedupe_key_key" ON "notifications"("recipient_id", "dedupe_key");
CREATE INDEX IF NOT EXISTS "notifications_recipient_id_read_at_created_at_idx" ON "notifications"("recipient_id", "read_at", "created_at");
CREATE INDEX IF NOT EXISTS "notifications_branch_id_created_at_idx" ON "notifications"("branch_id", "created_at");
CREATE INDEX IF NOT EXISTS "notifications_due_at_idx" ON "notifications"("due_at");
