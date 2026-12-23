# School tenancy (Phase 1)

> Since migration 015, what someone may do inside a school comes from roles and permissions, not from "admin" and duties:
> see `docs/ROLES_AND_CAMPUSES.md`. The wall between schools described here is unchanged.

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

Superseded by `docs/NEON_PRODUCTION_SETUP.md` (exact rollout, roles, env vars). Since migration 009:

- `gradepath_app` is created by the migration (NOLOGIN, NOSUPERUSER, NOBYPASSRLS, NOINHERIT, no CREATEDB/CREATEROLE)
  with least-privilege grants; the owner only adds a password (`ALTER ROLE gradepath_app WITH LOGIN PASSWORD ...`).
  Do not create it in the Neon console (console roles join `neon_superuser`, which can bypass RLS).
- On top of "same school", RESTRICTIVE policies check the user's active role in the school for every write to academic
  records (admin-only structure and locks, subject-teacher scores, form-teacher comments, staff announcements).
- `checkRole` also refuses a role that inherits BYPASSRLS/superuser or owns the tables.
- Each transaction also sets `statement_timeout` (15 s) transaction-locally.
- Security model and residual risks: `docs/PRODUCTION_DATABASE_SECURITY.md`.

## Not covered yet

- Local development: the tenancy tables exist only on Postgres. The local SQLite server has no schools. Tests use PGlite
  as `gradepath_app` (migration 009), the same role and grants as production.
- No HTTP endpoints, invites or UI (Phase 2).
- Students without a GradePath account (enrolment) and guardians (Phase 2 and 6).
- School Box still uses its own `school-1` id (Phase 3).
