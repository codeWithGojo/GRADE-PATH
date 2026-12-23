# Roles, campuses and modules (GradePath 2.0, Phase 2)

Built on `feat/phase-2-foundation`. **Migrations 014 and 015 were applied to production on 23 Dec 2026. The code was merged into `main` (`006c0da`) and went live the same day. Schools see it once `GRADEPATH_SCHOOLS` is on.**

## What a school can do now

| Where | What |
|---|---|
| Run your school → School setup | School name and kind, switch modules on or off, campuses, departments |
| → Roles | See what each ready-made role includes; create the school's own |
| → Staff | Give and take away roles, for the whole school, one campus or one department, always or for this session only; move staff between campuses |
| → Campuses | Students, classes, attendance and, for finance roles, fees by campus. Shown once there are two campuses |
| → Activity log | Who changed what. Nobody can edit it |
| → Students → Open | Move a student to another campus |

A school with one campus sees none of the campus choices. Every school starts with one, "Main campus".

## Who can do what

- The **owner** can do everything. **Administrators** can do everything except money and creating roles.
- Only **Bursar** and **Accountant** see money by default. An accountant can record payments but not set fees or reverse a payment.
- Teachers need no role: they work with the classes and subjects they're given, as before.
- Nobody can give, or build, a role that does more than they can. Only the owner can change the owner or people who manage staff.
- The exact list is in the Roles tab and in `role_permissions` (migration 015).

## How it's enforced

1. `tenancy.may(user, school, permission, work)` answers with a clear message. `access.needAt(...)` checks the campus and department.
2. The row-level policies in migration 015 check the same permission again in Postgres, so a missed check in the code still can't change a record.
3. A module that's off is refused in both places. Its records stay.
4. Membership changes only through an accepted invite. Suspending someone or marking them as left locks them out in the same transaction.

## What changes for existing data

- Every class, student and invoice gets the main campus.
- Old duties become roles. Finance becomes Bursar, and the other duties become their officer roles.
- **Administrators lose access to money.** The owner must give Bursar or Accountant to anyone who should keep it.
- Staff already marked suspended or left lose access when 014 runs.
- Members with "viewer" access to an organisation no longer see fee totals.

## Rehearsal on Neon (23 Dec 2026)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), a fresh copy of `production`. Production itself was only read during the rehearsal.

- Production has no schools yet, so two made-up schools (25 students, 6 staff, 10 invoices) were added to the copy first.
- Both migrations applied without errors, as `gradepath_owner`. The 2 real accounts and 2 sessions were still there.
- Tables, columns, constraints, indexes, policies, functions, triggers, row security, app grants and the role lists matched, by fingerprint, a
  database built from the files (105 tables).
- Every student, class, invoice and application got its main campus. Suspended and former staff were locked out; finance duty became Bursar.
- Signed in as `gradepath_app`: owner and bursar saw invoices, the administrator saw none, and another school's owner saw none of this school's
  students. An administrator couldn't make themselves bursar or suspend the owner.
- **Not tested on Neon:** the down files (they restore every rule exactly on PGlite), `npm run migrate:postgres`, and the running site against the copy.
  The SQL was entered through the connector.

## Applied to production (23 Dec 2026)

At the owner's request, through the Neon connector, with the statements that were rehearsed. Structure and role lists gave the same fingerprints as the
files; the 2 accounts were unchanged; the live pages and `/api/status` answered as before. **The way back is the branch `pre-014-20261223`
(`br-sweet-surf-bgx62b7e`): keep it.**

To undo the code, revert merge `006c0da`. Code from before that merge uses a function 015 removed, so with it keep `GRADEPATH_SCHOOLS` unset or roll 015 back
too. Each file has a down file, tested in
`test/migration-owner.test.mjs`. Rolling 015 back removes roles the school made and who held them.

## Tests

- `test/school-access.test.mjs`: 28 actions tried by the owner and all 12 ready-made roles; cross-school, cross-campus, escalation, modules, former staff, transfers.
- `test/platform-context.test.mjs`: every use of the all-schools context is listed with its reason. A new use fails until it's reviewed.
- `scripts/e2e-institutions.mjs`: the same screens in a real browser.

## Known limits

- Calendar, announcements and rooms belong to the whole school, not one campus.
- A role for a faculty doesn't cover the departments inside it.
- Results have approval steps (`docs/RESULTS_APPROVAL.md`); reversals, refunds, discounts and expenses need a second person (`docs/SCHOOL_FINANCE.md`), which closes finding 3. Payroll doesn't exist yet.
