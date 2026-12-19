-- Release B business-data reset.
-- Deletes all transactional CRM business data while preserving organization
-- configuration and history: branches, users, permission-set assignments,
-- permission sets, status definitions, document sequences, saved views and
-- audit logs are intentionally kept.
--
-- Approved keep list: branches, users + permission-set assignments,
-- permission sets, status definitions, document sequences, saved views,
-- audit logs.
-- Approved delete list: companies, contacts, leads, opportunities,
-- accreditations, projects, activities, competitors, account relationships,
-- opportunity contact roles, vendors/vendor contacts/vendor materials/products,
-- documents, import batches, weekly report notes, event outbox, rate-limit rows.
--
-- Safe and idempotent; run inside a transaction (db-run-migration --transactional).

DELETE FROM "activities";
DELETE FROM "documents";
DELETE FROM "opportunity_contact_roles";
DELETE FROM "opportunities";
DELETE FROM "leads";
DELETE FROM "accreditations";
DELETE FROM "projects";
DELETE FROM "account_relationships";
DELETE FROM "contacts";
DELETE FROM "competitors";
DELETE FROM "companies";
DELETE FROM "vendor_materials";
DELETE FROM "vendor_contacts";
DELETE FROM "vendors";
DELETE FROM "products";
DELETE FROM "import_batches";
DELETE FROM "weekly_report_notes";
DELETE FROM "EventOutbox";
DELETE FROM "RateLimit";
