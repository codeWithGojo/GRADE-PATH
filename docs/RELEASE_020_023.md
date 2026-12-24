# Release plan: migrations 020 to 023 and phases 3d, 3e, 5, 6

**Nothing here has been done yet.** Each numbered step that touches Neon, `main` or Vercel needs the owner's yes.

| Migration | Adds | Changes existing rows |
|---|---|---|
| 020 | Leave, workload, salaries, payroll | No |
| 021 | School badge, colour and menu | No |
| 022 | School-run JAMB: candidates, mocks, papers, attempts | No |
| 023 | The database checks who belongs to a school; cheaper rules | No, rules only |

## Order

1. **Make room.** Neon is at its 10-branch limit. Suggested to delete: `upgrade-verify-20261222`. Look inside first. Never delete `rehearse-010-013-20261223`,
   `pre-010-20261223`, `pre-014-20261223` or `pre-016-20261224`.
2. **Rehearse** on `rehearse-014-015-20261223`, already at version 19. Compare it with production, apply 020 to 023 as `gradepath_owner`, compare with a database
   built from the files, run the four down files, then apply again. Check as `gradepath_app`: a stranger reads nothing, a bursar sees no salaries.
3. **Measure** there: a term's bills and payments for 2,000 students, and many people at once.
4. **Back up:** a new Neon branch from production, `pre-020-<date>`. Check its version (19) and accounts.
5. **Apply** 020, 021, 022, 023 to production, in that order, each in its own transaction.
6. **Merge** `feat/phase-7-release` into `main`. It contains every branch before it. Both Vercel projects build from `main`.
7. **Check the live site:** home, `/practice`, `/jamb-cbt`, `/school`, `/api/status`; a made-up sign-in is refused; Super Admin signs in and Health says the
   database is at 23; the student and parent Courses pages stop answering 404.

**The database goes first.** The new code needs the new tables.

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
