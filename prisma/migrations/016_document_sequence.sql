-- Phase 1a: transactional DocumentSequence table for quote / document numbering (I-11).
-- Seeds the shared CEC series at last_number = 757 so the next issued number is CEC0758.
CREATE TABLE IF NOT EXISTS "document_sequences" (
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "branch_id" TEXT,
  "prefix" TEXT NOT NULL,
  "last_number" INTEGER NOT NULL DEFAULT 0,
  "pad_width" INTEGER NOT NULL DEFAULT 4,
  "description" TEXT,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "document_sequences_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "document_sequences_key_key" ON "document_sequences"("key");
CREATE INDEX IF NOT EXISTS "document_sequences_branch_id_idx" ON "document_sequences"("branch_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'document_sequences_branch_id_fkey'
  ) THEN
    ALTER TABLE "document_sequences"
      ADD CONSTRAINT "document_sequences_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

INSERT INTO "document_sequences" ("id", "key", "branch_id", "prefix", "last_number", "pad_width", "description", "updated_at")
VALUES ('seq_quote_cec', 'quote:CEC', NULL, 'CEC', 757, 4, 'Shared Coldprime quotation number series (CEC0758+)', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
