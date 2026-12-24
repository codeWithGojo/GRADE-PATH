# Migrations 016 to 019: rehearsal and production (24 Dec 2026)

016 programmes and courses, 017 results approval, 018 school finance, 019 Super Admin. **In production since 24 Dec 2026.** The code that uses them went live the same day (`main` `ae4d9de`).

## Production

1. At the owner's request, the Neon branch `restore-test-20261221` was deleted to make room. It held only an old copy of the same 2 accounts.
2. Backup: Neon branch `pre-016-20261224` (`br-red-tree-bgykj0c4`), checked before the change: version 15, 105 tables, the same accounts. Keep it until the new code has run for a while.
3. 016, 017, 018 and 019 applied in order, each in one transaction, with the statements used in the rehearsal.
4. All 14 fingerprints match the files: 132 tables. The 2 accounts and 2 sign-ins are unchanged; nobody is suspended; there are no schools.
   The one GradePath admin is the one Super Admin, not set up yet. The app's own login sees no GradePath staff or tickets.
5. Live site: the home page, `/practice` and `/api/status` answer, and a sign-in with a made-up account is refused in the normal way. One of 9 loads of
   `/practice` stalled for 25 seconds from the owner's PC; stalls like this were seen before the migrations too.

**Way back:** the four down files, 019 first, or the backup branch. Not tested: a real sign-in, `npm run migrate:postgres` against Neon, load.

## Rehearsal: where

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`). Neon refused a new copy: the project is at its branch limit (10). This copy was compared with
production first: the same columns, constraints, indexes, policies, functions, triggers, migrations and the same 2 real accounts. It also holds two made-up
schools (25 students, 6 staff, 10 invoices) from the last rehearsal. Production was only read.

## Rehearsal: results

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

## Code deployed (24 Dec 2026)

- `main` `ae4d9de` is byte for byte the tested branch. Vercel reported the deployment complete.
- 72 of 73 top-level site files match a local build. `sw.js` differs only in its cache name, which depends on line endings.
- `/api/announcements` answers (it didn't exist before), a sign-in with a made-up account is refused normally, and school and support routes ask for a sign-in.
- Home, workspace, practice and account pages open in a browser. In Chrome the offline worker installs and takes control.
- Not checked: a real sign-in, Vercel's server logs, load.

## Next

Deploy the Super Admin app (`docs/SUPER_ADMIN.md`), check a new school's approval, then decide on `GRADEPATH_SCHOOLS`.
