# Production verification report — Neon database readiness

Date: 20–21 Dec 2026. Branch: `feat/neon-production-hardening`. Production database: **migrations 004–009 applied on
21 Dec 2026 ~04:15 UTC with the owner's approval** (see "Production rollout" below).

## Update, 22 Dec 2026: still **NO-GO**

The app role now has its own login and Phases 7 and 8 are merged. What still blocks launch: 6-hour backups with no snapshots,
no branch protection, and the live role and Vercel settings not reconfirmed. See `NEON_PRODUCTION_READINESS_AUDIT.md`.
The sections below are the record of 20–21 December.

## Recommendation: **NO-GO** for switching school features on in production (migrations now applied)

The code, migrations and security boundary are ready and verified on a copy of production. Production now has
migrations 1–9, but the app still connects as a BYPASSRLS role, backups cover only 6 hours, and the Vercel configuration could
not be inspected. School features must stay off (`GRADEPATH_SCHOOLS` unset) until the blocking items below are done.

### Blocking before `GRADEPATH_SCHOOLS=on` (owner)
1. ~~Apply migrations 4–9 on `production`~~ — done 21 Dec 2026.
2. Give `gradepath_app` a password; switch Vercel Production `DATABASE_URL` to it (pooled host, `sslmode=require`).
3. Backups: snapshot schedule or longer history retention (`docs/DATABASE_BACKUP_AND_RECOVERY.md`).
4. Protect the `production` branch in Neon.
5. Confirm the Vercel project's current env (unverified here).

## Audit findings (Stage A)

| Area | Finding |
|---|---|
| Migrations in repo | 001–009, numbered without gaps; each one transaction, records its own version; runner has `--dry-run`; downs for 004–009. |
| Production state | `schema_migrations` = 1, 2, 3 (applied 23 Nov 2026). 15 tables, 2 users, 1 session, 0 payments. School tables absent. |
| Roles | Only `gradepath_owner` (BYPASSRLS, CREATEROLE). No restricted role existed. |
| RLS | Present on all school tables in migrations 004–008 (forced). Write rules were school-level only (any member could write any school record). **Fixed in 009.** |
| Pool | `max: 4`, no statement timeout, no idle timeout. **Fixed.** TLS relied on the URL. **Now enforced.** |
| Passwords | scrypt N=2^15 (below current OWASP guidance). **Now Argon2id with upgrade on sign-in.** |
| Tokens | Session, reset/verify, invites, device codes/secrets: random, stored as SHA-256 digests, expiring, revocable. OK. |
| Backups | 6-hour PITR, no snapshots. **Open.** |

## Changes made

- `migrations/postgres/009_app_role_and_role_policies.{up,down}.sql`
- `server/tenancy.mjs` (stricter role check, transaction-local timeouts), `server/postgres.mjs` (TLS guard, pool idle
  timeout, statement timeout), `server/store.mjs` (Argon2id).
- Tests: `test/rls-security.test.mjs` (11), `test/credentials.test.mjs` (4); four existing tests tightened from
  "0 rows changed" to "permission denied".

## Staging verification on real Neon (Postgres 18.7)

Branch `staging` (`br-polished-snow-bgq3b7m5`) = copy of production + migrations 004–009, applied as
`gradepath_owner`, one transaction per file, all succeeded. Existing data intact (2 users).
To test as the app role, staging only: `GRANT gradepath_app TO gradepath_owner WITH INHERIT FALSE, SET TRUE`
(lets the owner `SET ROLE gradepath_app`; not part of the migration, not for production).

| Check (as `gradepath_app`) | Result |
|---|---|
| Role attributes | no superuser, BYPASSRLS, createdb, createrole, replication, inherit, login; member of no role |
| Tables with `school_id` lacking forced RLS | none (26 tables) |
| Policies | 85, of which 39 restrictive; no SECURITY DEFINER functions |
| Privileges | cannot UPDATE `audit_log`, DELETE `exam_results`, INSERT `schema_migrations`, CREATE in schema |
| No tenant context | 0 students, 0 scores, 0 schools visible |
| Owner of school 1: rows of school 2 visible / updated / deleted | 0 / 0 / 0 |
| Insert a student into school 2 from school 1 | rejected: `new row violates row-level security policy` (42501) |
| Forged context (owner of school 2 claiming school 1): updates | 0 |
| Teacher: own class+subject scores / other subject / class records | 75 updated / 0 / 0 |
| Teacher inserts score for a subject they don't teach | rejected by `scores_teacher_insert` (42501) |
| Parent: update scores / delete students / post announcement | 0 / 0 / rejected (42501) |
| Owner edits audit log | `permission denied for table audit_log` (42501) |
| Tampered rows after all attempts | 0 |

## Local test suite

`npm run lint`: 137 files OK. `npm test`: **168 pass, 0 fail** (PGlite as `gradepath_app` for all school tests).
`npm run build`: see STATUS.md. A reported one-off failure of `test/server.test.mjs` could not be reproduced
(3 isolated runs + 2 full runs passed).

## Not verified here

- Vercel environment and the role the live site uses (connector had no access to the project).
- Production after rollout (nothing applied).
- The existing individual-student flows against Postgres as `gradepath_app` end-to-end on Neon (they pass on
  SQLite/PGlite tests; repeat on staging with a preview deployment before switching production).
- School Box sync against Neon staging (covered by PGlite tests with the same migrations).
- Concurrency/load beyond single-query plans.

## Production rollout (21 Dec 2026)

1. Backup branch `pre-009-20261221` (`br-rapid-cake-bgpeaoug`) created from `production` immediately before.
2. Pre-check: `schema_migrations` = 1, 2, 3; no school tables; no `gradepath_app`; 2 users, 1 session.
3. Applied 004, 005, 006, 007, 008, 009 as `gradepath_owner`, one transaction per file (same statements as staging).
   All succeeded.
4. Post-check on `production`:

| Check | Result |
|---|---|
| `schema_migrations` | 1–9 |
| `gradepath_app` | NOLOGIN, no superuser/BYPASSRLS/createdb/createrole/replication/inherit; member of no role |
| Members of `gradepath_app` | `gradepath_owner` with ADMIN only (Postgres 16+ automatic creator grant; no SET, no INHERIT) |
| Tables with `school_id` / lacking forced RLS | 26 / none |
| Policies / restrictive / SECURITY DEFINER | 85 / 39 / none (identical to staging) |
| App privileges | no UPDATE on audit_log, no DELETE on exam_results, no INSERT on schema_migrations, no CREATE; SELECT on users and INSERT on payments kept |
| Existing data | 2 users, 1 session, 0 subscriptions, 0 payments, 0 backups — unchanged; 0 schools |

The live app is unaffected: it still uses its current `DATABASE_URL` (expected `gradepath_owner`), the new tables are
empty, and school routes stay off without `GRADEPATH_SCHOOLS=on`. Attack tests were not repeated on production (that
would need a SET grant to the owner); the catalog is identical to staging, where every case passed.

## App role switch (21 Dec 2026, ~04:35 UTC)

The owner gave `gradepath_app` LOGIN and a password in the Neon SQL Editor and pointed the Vercel Production
`DATABASE_URL` at it (pooled host). `pg_stat_activity` on `production` then showed the site connecting as
`gradepath_app` via pgbouncer, and a sign-in session row was written successfully. Neon branch protection was
refused by the current plan; backups are still 6 h history with no snapshots.

## Post-rollout checks (owner, after switching DATABASE_URL to gradepath_app)

1. `SELECT version FROM gradepath.schema_migrations ORDER BY 1` → 1…9.
2. Re-run the catalog query from this report on `production` (role attributes, forced RLS, privileges).
3. Sign in with an existing account → works; its `password_hash` now starts with `$argon2id$`.
4. Workspace backup/restore, billing page, `/api/status` → unchanged.
5. With `GRADEPATH_SCHOOLS=on`: create a school, invite a teacher, enter scores, publish, parent view.
