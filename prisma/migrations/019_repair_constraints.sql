-- Phase 0 repair: constraints/indexes that earlier manual migrations missed.
-- Additive and idempotent. Apply only after PITR, a successful restore drill,
-- and a fresh pre-migration dump exist (C-14/no-staging safety rule).

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'users_branch_id_fkey'
      AND conrelid = '"users"'::regclass
  ) THEN
    ALTER TABLE "users"
      ADD CONSTRAINT "users_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'email_templates_branch_id_fkey'
      AND conrelid = '"email_templates"'::regclass
  ) THEN
    ALTER TABLE "email_templates"
      ADD CONSTRAINT "email_templates_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "email_templates_branch_id_idx" ON "email_templates"("branch_id");
CREATE INDEX IF NOT EXISTS "email_logs_branch_id_idx" ON "email_logs"("branch_id");
CREATE INDEX IF NOT EXISTS "email_logs_from_user_id_idx" ON "email_logs"("from_user_id");
CREATE INDEX IF NOT EXISTS "email_logs_status_idx" ON "email_logs"("status");
