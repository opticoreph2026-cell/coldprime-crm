-- Phase 5–13 follow-up: Cross-object Document attachments on
-- Quotations (Customer POs / signed proposals), DesignRequests (CAD plans),
-- Invoices (BIR 2307 / OR scans), and ServiceTickets (field photos / PMS reports).
-- Additive and idempotent.

ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "quotation_id" TEXT;
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "design_request_id" TEXT;
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "invoice_id" TEXT;
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "service_ticket_id" TEXT;

CREATE INDEX IF NOT EXISTS "documents_quotation_id_idx" ON "documents"("quotation_id");
CREATE INDEX IF NOT EXISTS "documents_design_request_id_idx" ON "documents"("design_request_id");
CREATE INDEX IF NOT EXISTS "documents_invoice_id_idx" ON "documents"("invoice_id");
CREATE INDEX IF NOT EXISTS "documents_service_ticket_id_idx" ON "documents"("service_ticket_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documents_quotation_id_fkey') THEN
    ALTER TABLE "documents" ADD CONSTRAINT "documents_quotation_id_fkey"
      FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documents_design_request_id_fkey') THEN
    ALTER TABLE "documents" ADD CONSTRAINT "documents_design_request_id_fkey"
      FOREIGN KEY ("design_request_id") REFERENCES "design_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documents_invoice_id_fkey') THEN
    ALTER TABLE "documents" ADD CONSTRAINT "documents_invoice_id_fkey"
      FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documents_service_ticket_id_fkey') THEN
    ALTER TABLE "documents" ADD CONSTRAINT "documents_service_ticket_id_fkey"
      FOREIGN KEY ("service_ticket_id") REFERENCES "service_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
