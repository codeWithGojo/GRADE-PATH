# School tenancy (Phase 1)

Each school's data is walled off by Postgres itself, not only by app code. This page covers how it works and the
production steps the owner takes before any school feature goes live. Phase 1 adds the foundation only: nothing in
`server.mjs` calls it yet, so the live site behaves exactly as before.

## How it works

| Piece | File |
|---|---|
| Tables `schools`, `school_memberships`, `audit_log` + row-level security policies | `migrations/postgres/004_tenancy.up.sql` (rollback: `004_tenancy.down.sql`) |
| Drizzle definitions of the same tables | `server/tenancy-schema.mjs` |
| Service: `createSchool`, `schoolsFor`, `inSchool`, `asPlatform`, `audit`, `withContext` | `server/tenancy.mjs` |
| Wiring to the production pg pool | `server/tenancy-pg.mjs` |
| Migration runner | `server/pg-migrations.mjs`, `npm run migrate:postgres` |
| Tests on a real Postgres engine (PGlite) | `test/tenancy.test.mjs` |

1. Every school query runs in a transaction that first sets `app.user_id`, `app.school_id` and `app.platform` with
   `set_config(..., true)`. The values vanish when the transaction ends, so a pooled connection never carries them over.
2. The policies only show rows whose `school_id` matches `app.school_id`. A person also sees the schools they belong to,
   and their own membership rows, for the school switcher. Nothing set = no rows.
3. `inSchool(userId, schoolId, roles, work)` checks an active membership with one of `roles` in an active school before
   running `work`. A school that does not exist and one the user cannot see give the same 403.
4. `asPlatform(userId, work)` is for GradePath staff (`users.role = 'admin'`); the role is checked in the database inside
   the same transaction.
5. `audit_log` has insert and select policies only, so the app cannot edit or delete entries.
6. The school id must always come from the server (a membership check or an id the server just created), never from a
   request body as-is.

## Before production (owner steps)

These change the production database, so they are the owner's call (CLAUDE.md). None has been done.

1. Back up the Neon database (Neon branch or `pg_dump`).
2. Dry run, then apply the migration with the owner role:
   `DATABASE_URL=<owner connection> npm run migrate:postgres -- --dry-run`, then without `--dry-run`.
3. Create the role the app will use. Row-level security is skipped for superusers and roles with BYPASSRLS, and the
   service refuses to start on such a role:
   ```sql
   CREATE ROLE gradepath_app LOGIN PASSWORD '<generate one>' NOSUPERUSER NOBYPASSRLS;
   GRANT USAGE ON SCHEMA gradepath TO gradepath_app;
   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA gradepath TO gradepath_app;
   ALTER DEFAULT PRIVILEGES IN SCHEMA gradepath GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gradepath_app;
   ```
   Then point the Vercel `DATABASE_URL` at `gradepath_app`. Keep the owner connection for migrations only.
4. Check on a Neon branch first that the existing account, sync and billing flows still work with the new role.

## Not covered yet

- Local development: the tenancy tables exist only on Postgres. The local SQLite server has no schools. Tests use PGlite.
- No HTTP endpoints, invites or UI (Phase 2).
- Students without a GradePath account (enrolment) and guardians (Phase 2 and 6).
- School Box still uses its own `school-1` id (Phase 3).
