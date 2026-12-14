# STAGING SETUP — Phase 0

> **DORMANT (2026-12-15, C-14).** External staging is bypassed: do not create a staging Supabase project, staging Vercel project, or staging deployment unless Julius explicitly reopens C-14. CI Postgres 16 and non-mutating Vercel Preview are the only pre-production checks. The `staging-check`, `staging-rehearsal`, and `staging-deploy` jobs were removed from `.github/workflows/ci.yml`; restore them before using this guide.

Status: **DORMANT — not provisioned; superseded by C-14.**
Owner: Julius (Supabase/Vercel/GitHub access) · Operator: OpenCode/ops on instruction.
Created: 2026-12-07 · Updated: 2026-12-15 · Phase: 0

The staging jobs that this guide originally described were removed from `.github/workflows/ci.yml` on 2026-12-15 (C-14). If C-14 is reopened, restore the jobs first; the rest of this guide describes the separate staging Supabase project and Vercel project.

## 1. Create the staging Supabase project

1. Create a **separate** Supabase project named `coldprime-staging` in the same organisation and nearest region as production. Staging does not need PITR; PITR is a production control.
2. Copy the **direct** connection string (port 5432) or the session pooler string. Do not use the transaction pooler for dumps or migrations.
3. URL-encode the password if it contains special characters. Keep the string in the password manager, never in the repo or a shell profile.

## 2. Seed a production-shaped copy

The `.sql` migrations are forward-only patches that reference legacy tables, so an empty database cannot be built from `prisma/schema.prisma`. Staging must start from a production-shaped copy.

1. Take a logical dump from production using `docs/RUNBOOK_BACKUP.md` §5.1–§5.2.
2. Restore it into staging:

   ```bash
   pg_restore \
     --dbname="$STAGING_DATABASE_URL" \
     --clean --if-exists \
     --no-owner --no-privileges \
     coldprime-YYYY-MM-DD.dump
   ```

3. Verify a few row counts against the dump manifest:

   ```sql
   SELECT count(*) FROM "Company";
   SELECT count(*) FROM "Lead";
   SELECT count(*) FROM "AuditLog";
   ```

4. Keep the copy private. It contains real client data. If a full copy is not allowed, restore schema plus a sanitized subset and record what was sanitized in the phase report.

**Migration state:** the staging copy should be at the **previous** migration so CI can rehearse the pending patch. At the time of writing, production is at `014_rate_limit.sql` and `015_event_outbox.sql` is pending. If the copy already contains the newest patch, the rehearsal may fail on a future non-idempotent patch. This repo has no migration ledger; keep staging one patch behind and let the rehearsal apply the next one. A ledger belongs in Phase 1a.

## 3. Add the GitHub environment and secrets

In GitHub: **Settings → Environments → New environment → `staging`**.

Add these as **environment secrets**:

| Secret | Value |
|---|---|
| `STAGING_DATABASE_URL` | Staging Supabase direct/session connection string |
| `STAGING_DEPLOY_HOOK_URL` | Vercel staging project deploy hook URL |
| `STAGING_APP_URL` | Stable staging URL, no trailing slash (for example `https://coldprime-crm-staging.vercel.app`) |

`staging-check` declares `environment: staging`, so environment-scoped secrets are visible to it. If you later add required reviewers to the `staging` environment, every push to `main` will wait for approval before the check runs. That is acceptable for a controlled staging gate, but decide it deliberately.

## 4. Create the Vercel staging project

1. Create a **second** Vercel project from the same repository, named `coldprime-crm-staging`.
2. Use the repository root, the Next.js preset, and Node 22. The build command stays `npm run build`.
3. Copy the production environment variables, then change:
   - `DATABASE_URL` → the staging Supabase string;
   - any base/auth URL → the staging URL;
   - `AUTH_SECRET` → a **new** value, not the production one;
   - `AUTH_ADMIN_EMAIL` / `AUTH_ADMIN_PASSWORD` → a staging test account;
   - `CRON_SECRET` → a staging value.
4. Leave Gmail/IMAP/SMTP variables unset unless you are deliberately testing email. `vercel.json` schedules `/api/emails/check-replies` daily; disable crons in the staging project or leave the email credentials unset so the job cannot send or mutate production mailboxes.
5. Give the project a stable staging domain. Put that URL in `STAGING_APP_URL`.
6. Create a **deploy hook** for the `main` branch and put the URL in `STAGING_DEPLOY_HOOK_URL`.
7. Choose one trigger path:
   - **Recommended:** disable automatic Git deployments for the staging project and deploy only through the hook. CI then guarantees a deploy only after a green CI run and a successful migration rehearsal.
   - **Acceptable:** leave Git auto-deploy on and treat the hook as a redundant trigger. You will get duplicate staging builds.

Never point the staging project at the production database.

## 5. First run

1. Add the three secrets.
2. Re-run the latest `main` workflow, or push a small documentation commit.
3. Expected sequence:
   - `staging-check` → success, `configured=true`, `deploy_configured=true`;
   - `staging-rehearsal` → applies `015_event_outbox.sql` with `--strict`, `db:check` passes;
   - `staging-deploy` → Vercel build starts, then `STAGING_APP_URL/login` returns 200.
4. If `staging-check` reports `configured=false`, the secret is not visible: confirm the environment is named exactly `staging`, the secret is environment-scoped (not only repository-scoped), and the job declares the environment.

## 6. Evidence to record

Add these to `docs/PHASE_REPORTS/phase-0.md` and `docs/RUNBOOK_BACKUP.md` where relevant:

- GitHub Actions run id, commit, and date;
- the patch file applied by the rehearsal;
- staging URL and the `/login` smoke result;
- confirmation that the staging app used the staging database, not production.

Do not record connection strings, passwords, or real financial figures.

## 7. Reset / failure handling

- If the rehearsal fails, fix forward with a new numbered patch. Do not edit a patch that has already been applied.
- To rebuild staging, restore a fresh production dump, keep it one patch behind, and re-run the workflow.
- If the deploy hook succeeds but the app does not respond, check the Vercel build log and the staging environment variables before re-running.

## 8. Security

- Staging holds a production-shaped dataset. Restrict Vercel and Supabase access to the same people who can access production.
- Do not share staging links publicly or index them.
- Rotate the staging database password and `AUTH_SECRET` if either is exposed.
