# Migrations 016 to 019: rehearsal on Neon (24 Dec 2026)

016 programmes and courses, 017 results approval, 018 school finance, 019 Super Admin. **Not in production.**

## Where

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`). Neon refused a new copy: the project is at its branch limit (10). This copy was compared with
production first: the same columns, constraints, indexes, policies, functions, triggers, migrations and the same 2 real accounts. It also holds two made-up
schools (25 students, 6 staff, 10 invoices) from the last rehearsal. Production was only read.

## Results

- All four applied without errors, each in one transaction, as `gradepath_owner`, with a 5 second lock limit.
- 14 fingerprints (tables, rules, grants, roles and permissions) match a database built from the files: 132 tables.
- The 2 real accounts are unchanged. The one GradePath admin became the one Super Admin, not set up yet. Sample schools stayed open; students and invoices were kept.
- Signed in as `gradepath_app`: a school owner sees no GradePath staff, can't make themselves one, can't change the school's status or give it modules. A
  bursar can't approve their own discount or cut a bill alone; the owner's approval lowered it. An administrator sees no money. Another school's owner sees
  nothing of this school. A new school sent as open is saved as waiting.
- The four down files brought back production's current structure exactly and kept the sample records. That run was cancelled, so the copy is at 019.

## Today's live code on the new database

The migrations go in before the code, so the code on `main` was tested against a database at 019 (PGlite): 283 of 291 tests pass with school approval off.
The other 8 concern schools only: a new school waits for approval, which that code can't handle; one person can no longer reverse a payment or lower a bill
alone; and one test counts migrations. Accounts, practice and everything else students use pass. **So keep `GRADEPATH_SCHOOLS` unset until the new code is live.**

## Found, not caused by these migrations

The database lets anyone whose session names a school read its `students` rows; it doesn't check membership itself. The server does, before it names the
school, and suspended and former staff are refused (`test/school-access.test.mjs`). So there is no known way in, but the database should refuse as well. Audit finding 13.

## Before production

1. Free one Neon branch (owner decides which) so there is room for a backup, `pre-016-…`.
2. Make the backup, then apply 016, 017, 018, 019 in order, then compare fingerprints.
3. Only then merge and deploy the code.

**Not tested:** `npm run migrate:postgres` against Neon (the SQL went in through the connector), the running site against the copy, load.
