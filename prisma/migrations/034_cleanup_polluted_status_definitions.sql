-- Clean up legacy call-log junk and duplicate rows from status_definitions
-- across branches while preserving any row still referenced by live records.
-- Idempotent and safe across both fresh CI databases and live Supabase.

-- 1. Company statuses: keep Active, Inactive, Pending, Prospect, Archived;
--    remove unused legacy outreach states (call again, No Answer, Text, etc.)
DELETE FROM "status_definitions" sd
WHERE sd."type" = 'company'
  AND sd."name" IN (
    'Approve', 'call again', 'Emailed', 'No Answer',
    'Not available', 'On going', 'Rejected', 'Text'
  )
  AND NOT EXISTS (
    SELECT 1 FROM "companies" c
    WHERE c."branch_id" = sd."branch_id"
      AND c."status" = sd."name"
      AND c."deleted_at" IS NULL
  );

-- 2. Opportunity stages: remove duplicate / accreditation / legacy junk stages
--    when no active opportunity references them.
DELETE FROM "status_definitions" sd
WHERE sd."type" = 'opportunity'
  AND sd."name" IN (
    'Accredited', 'Confirmed', 'Documents Submitted', 'Inactive',
    'Proposal Sent', 'Rejected', 'Technical Discussion', 'Under Review'
  )
  AND NOT EXISTS (
    SELECT 1 FROM "opportunities" o
    WHERE o."branch_id" = sd."branch_id"
      AND o."status" = sd."name"
      AND o."deleted_at" IS NULL
  );

-- 3. Project statuses: remove call-log / industry junk rows when unused.
DELETE FROM "status_definitions" sd
WHERE sd."type" = 'project'
  AND sd."name" IN (
    'Call Again', 'Declined', 'Email Sent', 'Email Sent, for Contact',
    'Emailed', 'Executed Emails Sent', 'Infrastructure Solutions',
    'New', 'No Answer', 'Ongoing', 'Unattended / Not in Service'
  )
  AND NOT EXISTS (
    SELECT 1 FROM "projects" p
    WHERE p."branch_id" = sd."branch_id"
      AND p."status" = sd."name"
      AND p."deleted_at" IS NULL
  );

-- 4. Industry choices: remove exact duplicate typo rows when unused.
DELETE FROM "status_definitions" sd
WHERE sd."type" = 'industry'
  AND sd."name" IN ('Architecture Firm', 'Constructions')
  AND NOT EXISTS (
    SELECT 1 FROM "companies" c
    WHERE c."branch_id" = sd."branch_id"
      AND c."industry" = sd."name"
      AND c."deleted_at" IS NULL
  );
