# Migrations 010 to 012

They only add things. No existing column is changed or removed. **010 to 013 were applied to production on 23 Dec 2026**, at the owner's
request, through the Neon connector. The way back is the branch `pre-010-20261223` (`br-raspy-boat-bgedspoz`), deleted on 24 Dec 2026 at the owner's request to make room for the 024 backup.

| File | New tables | Change to existing tables |
|---|---|---|
| `010_school_operations` | 23: staff profiles, counters, admission forms, applications, student movements, link codes, attendance registers and marks, staff attendance, rooms, periods, timetables, lessons, assignments, submissions, resources, files, calendar, fee items, invoices, invoice lines, fee payments, guardian messages | read policies for a linked student; an index on `students.user_id` |
| `011_cbt_centres` | 14: centres, members, invites, labs, devices, maintenance, questions, exams, sessions, candidates, bookings, attempts, staffing, incidents | `audit_log.centre_id` (nullable) |
| `012_organisations_and_billing` | 12: organisations, members, invites, linked schools, join codes, campus access, plans, accounts, subscriptions, invoices, payments, events | `audit_log.organisation_id` (nullable) |

School and centre tables force row-level security. Money is stored in kobo. Clashes in timetables and lab bookings are refused
by the database itself, so two people saving at once can't both succeed.

`013_practice_centre` follows these and adds 7 tables for the Self-Practice Centre (see `PRACTICE_CENTRE.md`). It needs 010 first.

## What was tested

- Apply, roll back to 9 and apply again on in-process Postgres (PGlite), as a superuser (`test/tenancy.test.mjs`) and as an owner
  that isn't a superuser, as on Neon (`test/migration-owner.test.mjs`). An existing school survives.
- **Rehearsed on Neon on 23 Dec 2026** with 013, on `rehearse-010-013-20261223` (`br-late-resonance-bgwb6jaw`), a fresh copy of `production`,
  as `gradepath_owner`. All four applied without errors and the 2 accounts and 2 sessions were still there. The SQL was entered through the
  connector, not with `npm run migrate:postgres`. Columns, constraints, indexes, policies, functions, triggers, row security, app grants and
  starting plans then matched, by fingerprint, a database built from the files (98 tables).
- **Production** then gave the same fingerprints; the accounts were unchanged and the live site answered as before.
- **Not tested on Neon:** the `.down.sql` files, `npm run migrate:postgres`, and the running site against the copy.

## Applying them (owner)

Done for 010 to 013. Kept for the next migrations.

1. In Neon, create a branch from `production` called `pre-010-<date>`. This is the way back.
2. Rehearsed on 23 Dec 2026 (above). To rehearse the command itself, use a disposable branch that holds migrations 1 to 9,
   such as `upgrade-verify-20261222`. In PowerShell, in the repository, set `$env:DATABASE_URL` to that branch's **owner** connection string, then:
   `npm run migrate:postgres -- --dry-run`, which should list 010 to 013, then `npm run migrate:postgres`.
3. Repeat on `production` in a quiet period. Clear the variable afterwards: `Remove-Item Env:DATABASE_URL`.
4. Deploy the code. Set `GRADEPATH_SCHOOLS=on` only after the NO-GO items in `NEON_PRODUCTION_READINESS_AUDIT.md` are closed.

Order matters: with schools switched on, the new code needs these tables. With schools off, it doesn't use them.

## Going back

Unset `GRADEPATH_SCHOOLS` and redeploy. That is enough for almost every problem and keeps the data. The `.down.sql` files **delete the
new tables and everything in them**, so use them on test branches, or on production only before anyone has used the new features.
