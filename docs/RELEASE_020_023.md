# Release plan: migrations 020 to 023 and phases 3d, 3e, 5, 6

**Released 24 Dec 2026: the database is at 023 and `main` `59c6250` is live. Step 3 is done only in part, and step 7 without a real sign-in.** Each further step that touches Neon, `main` or Vercel needs the owner's yes.

| Migration | Adds | Changes existing rows |
|---|---|---|
| 020 | Leave, workload, salaries, payroll | No |
| 021 | School badge, colour and menu | No |
| 022 | School-run JAMB: candidates, mocks, papers, attempts | No |
| 023 | The database checks who belongs to a school; cheaper rules | No, rules only |

## Order

1. **Make room. Done:** `upgrade-verify-20261222` was deleted at the owner's request. It held only an older copy of the same 2 accounts. (`pre-010-20261223` was later deleted, at the owner's request, for the 024 backup.) Never delete `rehearse-010-013-20261223`,
   `pre-014-20261223` or `pre-016-20261224`.
2. **Rehearse. Done, results below.** On `rehearse-014-015-20261223`, already at version 19: compare it with production, apply 020 to 023 as `gradepath_owner`, compare with a database
   built from the files, run the four down files, then apply again. Check as `gradepath_app`: a stranger reads nothing, a bursar sees no salaries.
3. **Measure** there (reading done, many people at once not done): a term's bills and payments for 2,000 students, and many people at once.
4. **Back up. Done:** `pre-020-20261224` (`br-small-king-bgesog7b`). A new Neon branch from production, `pre-020-<date>`. Check its version (19) and accounts.
5. **Apply. Done, results below.** 020, 021, 022, 023 to production, in that order, each in its own transaction.
6. **Merge** `feat/phase-7-release` into `main`. It contains every branch before it. Both Vercel projects build from `main`.
7. **Check the live site:** home, `/practice`, `/jamb-cbt`, `/school`, `/api/status`; a made-up sign-in is refused; Super Admin signs in and Health says the
   database is at 23; the student and parent Courses pages stop answering 404.

**The database goes first.** The new code needs the new tables.

## Code live (24 Dec 2026)

- `main` `59c6250` has the same files as the tested branch: 355 site tests, lint and build pass on it.
- Vercel reports both deployments complete. 86 of 87 top-level site files match a local build; `sw.js` differs only in its cache name. Super Admin's script and styles match.
- Home, practice, JAMB, account, school and Super Admin pages open. In Chromium the offline worker installs and takes control. It can't install in the Claude
  app's built-in browser, which is a limit of that browser.
- A made-up sign-in is refused; Super Admin, school and student data ask for a sign-in, and the two Courses addresses no longer answer 404.
- Not checked: a real sign-in, Super Admin's Health page, Vercel's server logs (the connection reaches another account), load.
- To go back: promote the previous deployment (`2208447`) in Vercel.

## Production (24 Dec 2026)

- The backup was compared with production before the change: version 19, 132 tables, the same accounts and row counts. Keep it until the new code has run for a while.
- 020, 021, 022 and 023 applied in order, each in one transaction, with the rehearsed statements. No errors.
- All 11 fingerprints match the files: 143 tables. The 2 accounts are unchanged to the last field, with 2 sign-ins and 1 Super Admin as before. There are no schools.
- Live site: the home, `/practice`, `/jamb-cbt` and `/account` pages, `/api/status` and `/api/announcements` answer in 2 to 3 seconds; a sign-in with a made-up account
  is refused normally; the Super Admin page opens.
- Not checked: a real sign-in, Super Admin's Health page (expected to report the version until the new code is live), load.

## Rehearsal results (24 Dec 2026)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), which is now at 023. Production was only read during the rehearsal.

- Before: production, the copy and a database built from the files had the same structure.
- 020, 021, 022 and 023 applied without errors, each in one transaction, as `gradepath_owner`, with a 5 second lock limit.
- After: 11 fingerprints (columns, rules, grants, functions, roles and so on) match the files. 143 tables. All 8 accounts and every sample record unchanged.
- As the app's own login: another school's owner, suspended staff and a stranger read no students, classes, bills, payroll or JAMB papers. A bursar and
  GradePath's own staff see no salaries. The bursar sees their own payslip only once it is paid. Whoever prepared the payroll couldn't approve it. A bursar can't change
  the badge or see JAMB papers, and an owner can't sit a mock for a student.
- The four down files restored production's structure exactly and kept the sample records. That run was cancelled, so the copy stays at 023.
- Reading 2,000 students, 2,000 bills and 1,400 payments took 1 to 2 ms each for an owner or bursar. A stranger's refusal took up to 0.1 s.

**Found:** a session that names a school can still list its `school_memberships` in raw SQL: IDs and roles, no names. The `users` table has no row rules at all, so raw
SQL could match those IDs to accounts. Both were so before these migrations, and no page or API is known to allow it. The rules that decide who is staff read the
membership table themselves, so closing this needs its own careful migration.

**Not tested:** many people at once on Neon (it needs the connection string, which must not be shown in a session), or the new code running against Neon.

## Today's live code on the new database

`main` at `2208447` was tested against a database at 023: 288 of 329 tests pass. All 41 failures come from three things, and all concern schools or Super Admin's Health page:
a parent accepting an invite code, the school leaderboard, and checks that count migrations. Accounts, practice, JAMB and everything else students use pass.
**So keep `GRADEPATH_SCHOOLS` unset until step 6 is done.** Between steps 5 and 6, Super Admin's Health page will say the version is wrong.

## Way back

- **Code:** Vercel can promote the previous deployment. If the database stays at 023, the limits above apply.
- **Database:** the down files, 023 first, then 022, 021, 020. 023 loses nothing. **The other three delete what was entered in their tables**, so once a
  school uses payroll, badges or JAMB mocks, fix forward instead or restore from the backup branch.

## Before launch (owner)

Add an authenticator, then remove `GRADEPATH_ADMIN_PASSWORD_ONLY` and `GRADEPATH_ADMIN_SETUP_CODE` in Vercel and redeploy. Add a second Super Admin. Then set plan
prices, try Paystack in test mode, add an email key, have a teacher approve JAMB questions, and only then turn on `GRADEPATH_SCHOOLS`.
