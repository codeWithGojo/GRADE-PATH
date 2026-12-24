# Neon production setup

How GradePath's Postgres is laid out on Neon, and the exact owner steps to switch school features on.
Verified against the live project on 20–21 Dec 2026 (read-only on production). No secret appears in this file.

## Project

| Item | Value (verified) |
|---|---|
| Neon project | `gradepath` (`polished-feather-55009984`), AWS eu-central-1 |
| Postgres | 18.7 |
| Database / schema | database `gradepath`, schema `gradepath` (plus `postgres` database, unused) |
| Extensions | `plpgsql` only |
| Compute | 0.25 CU fixed, scale-to-zero not configurable on this plan |
| History (PITR) window | 6 hours (`history_retention_seconds = 21600`) |
| Snapshots / schedule | none |

## Branches (environments)

| Branch | Id | Purpose | State |
|---|---|---|---|
| `production` | `br-summer-voice-bglnf5nw` | Live site | Migrations 1–19 (016–019 applied 24 Dec 2026). Not protected. |
| `pre-009-20261221` | `br-rapid-cake-bgpeaoug` | Rollback point taken just before 004–009 | Production as of 21 Dec 2026 ~04:12 UTC. Keep until schools are live. |
| `main` | `br-fragrant-shadow-bgmy1fqr` | Project default / root | Migrations 1–3. Parent of `production`. |
| `staging` | `br-polished-snow-bgq3b7m5` | Rehearsal of production changes | Copy of production + migrations 4–9 + seeded test schools (`stg-*`). |
| `pre-016-20261224` | `br-red-tree-bgykj0c4` | Rollback point taken just before 016–019 | Production at version 15, 24 Dec 2026. Keep. |

The restore drill branch `restore-test-20261221` was deleted on 24 Dec 2026 to make room (limit: 10 branches).

Rules:
- Local development and automated tests never use Neon: they use SQLite (`npm run dev`) and PGlite (`npm test`).
- Preview deployments must point at `staging` (or a branch of it), never at `production`.
- `production` should be marked **protected** in the Neon console (Branches → production → Protect). Not done yet.
- The default branch is `main`, not `production`. Tools that "omit the branch" hit `main`. Consider making
  `production` the default, or always pass the branch id.

## Roles

| Role | Used for | Attributes |
|---|---|---|
| `gradepath_owner` | Migrations only (owns all tables) | Neon-created: BYPASSRLS, CREATEROLE, CREATEDB. Never in the app's `DATABASE_URL`. |
| `gradepath_app` | The running app (Vercel) | Created by migration 009: The owner set its password and turned login on the same day, NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOINHERIT, member of no role. |
| `gradepath_admin` | The Super Admin app only | Created 24 Dec 2026 on production, by SQL, not by a migration. NOLOGIN until the owner sets a password, NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE, NOREPLICATION. Member of `gradepath_app` only (INHERIT TRUE, SET FALSE), so it gets the same table permissions and the same row-level security, now and after later migrations. |

`gradepath_admin` was made with `CREATE ROLE gradepath_admin NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION INHERIT;`
and `GRANT gradepath_app TO gradepath_admin WITH INHERIT TRUE, SET FALSE;`, after a rolled-back test on the rehearsal copy: no rows
without a context, no other school's students, admin screens' reads and writes work, and deleting staff, creating a table, turning off
row-level security and becoming `gradepath_app` are all refused. To switch it off: `ALTER ROLE gradepath_admin NOLOGIN;` (the student site is unaffected).

Create `gradepath_app` by migration (SQL), **not** in the Neon console: console/API-created roles join
`neon_superuser`, which can bypass RLS; the app refuses to start as such a role (`server/tenancy.mjs` `checkRole`).

## Production rollout (owner steps, in order)

Each step is a production change and needs the owner's explicit go-ahead.

Steps 1–3 were done on 21 Dec 2026 (backup branch `pre-009-20261221`, migrations 4–9 applied). Next is step 4.

1. **Backup point.** Note the time (UTC). Create a branch from `production` named `pre-009-<date>`
   (instant, copy-on-write). This is the rollback point beyond the 6-hour window.
2. **Dry run** (owner connection string, direct, not pooled):
   `DATABASE_URL=<owner URL for production> npm run migrate:postgres -- --dry-run` → expect
   `Would apply: 004_tenancy.up.sql, …, 009_app_role_and_role_policies.up.sql`.
3. **Apply:** same command without `--dry-run`. Each file is one transaction; a failure changes nothing and the
   runner stops. All 4–9 are additive (no table or column is dropped or rewritten; existing rows untouched).
4. **Give the app role a password** (Neon SQL editor, as `gradepath_owner`, on `production`):
   `ALTER ROLE gradepath_app WITH LOGIN PASSWORD '<generated, 32+ random chars>';`
   Generate it locally (e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`),
   paste it straight into Vercel, never into a file or chat.
5. **Vercel → Production env:** `DATABASE_URL = postgresql://gradepath_app:<password>@<production -pooler host>/gradepath?sslmode=require&channel_binding=require`
   (the pooled host has `-pooler` in its name). Keep `gradepath_owner` out of Vercel entirely.
   Preview env: a separate `gradepath_app` password on `staging`.
6. **Redeploy**, then run the checks in `docs/PRODUCTION_VERIFICATION_REPORT.md` → "Post-rollout checks":
   sign-in of an existing account (its hash is upgraded to Argon2id), workspace sync, billing page, `/api/status`.
7. Only after step 6 passes: `GRADEPATH_SCHOOLS=on` in Vercel Production, redeploy, create one real school and
   walk the school flow. School billing stays off (not part of this work).

Rollback: unset `GRADEPATH_SCHOOLS` (instant, data kept). If the app misbehaves on `gradepath_app`, put the previous
`DATABASE_URL` back (data unaffected). Schema rollback is the reviewed `NNN_*.down.sql` files, newest first, and is
almost never needed because 4–9 only add objects.

## Environment variables (Vercel)

| Variable | Production | Preview | Notes |
|---|---|---|---|
| `DATABASE_URL` | `gradepath_app` @ production pooler | `gradepath_app` @ staging pooler | Must include `sslmode=require` (server refuses otherwise). |
| `GRADEPATH_SCHOOLS` | `on` only after rollout step 6 | `on` | Off = school routes return 404, nothing else changes. |
| `PUBLIC_URL` | site URL | preview URL | Used in invite/consent links. |
| Mail, Paystack (test keys), AI keys | unchanged | unchanged | Not touched by this work. |

**Unverified:** the Vercel connector available in this session reaches a team with no GradePath project, so the
current Vercel variables could not be inspected. The owner should confirm which Neon branch and role the live
`DATABASE_URL` uses today (expected: `gradepath_owner` on `production`).
