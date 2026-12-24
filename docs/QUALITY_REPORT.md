# Quality report: Phase 6 (24 Dec 2026)

Branch `feat/phase-6-quality`. Everything here ran on the owner's PC with an in-process Postgres (PGlite). Migrations 020 to 023 were later rehearsed on a Neon copy: see `RELEASE_020_023.md`.

## Results

| Check | Result |
|---|---|
| Site tests | 355 of 355 pass |
| School Box tests | 87 pass, 0 fail, 1 skipped, after the updater fix |
| Lint, both builds | 258 files, 0 failed; 84 public files, 23 pages; 5 Super Admin files |
| Browser scripts | All 9 ran. School features pass; the accessibility problems they found are below |
| Migrations 020 to 023 | Go up, and each down file restores the exact rules before it |

## Who can reach what

`test/isolation.test.mjs` puts a row in every school table and asks the database itself, with the app's own login, not the website.

- **Outsiders:** a stranger, another school's owner, suspended staff, removed staff and a guardian who hasn't accepted. They read, change, add and delete nothing,
  apart from the few tables that are meant to be open or hold a person's own row.
- **Roles:** the 14 ready-made roles, plus a student and a guardian, against 25 sensitive tables. The expected readers are written out in the test, so a change is a decision.
- **A new table is covered the day it is added.**

**Failed before this phase (finding 13):** a stranger could read 67 tables in raw SQL if their session named the school, and add rows to 10. No page or API allowed
it, because the server checks first. Migration 023 makes the database refuse as well.

Fixed on a branch by migration 024 (not in production yet), except the part about staff: anyone whose session names a school can list who belongs to it (IDs and roles) in raw SQL, and the `users` table has no row rules. Any member of staff can still read setup tables, class lists and marks in raw SQL. The server is what narrows a teacher to their own classes there.

## Speed with a large school

`node scripts/load-check.mjs`: two schools, each with 2,000 students, 50 classes, 60 staff, 72,000 marks, 60,000 attendance marks and 2,000 bills.

| Page, as the owner | Before | After |
|---|---|---|
| First opening | 5.7 s | 1.8 s |
| Student list | 4.5 s | 0.2 s |
| School fees | 2.2 s | 1.0 s |
| Money | 1.6 s | 0.3 s |

"Before" also waited for the network to go quiet, so it is up to about half a second too high. Causes: 2,000 rows and every class editor drawn at once (562,000 page
elements), and database rules that asked "is this your child?" for every bill before asking "are you the bursar?".

**Many people at once:** 100 people, 400 requests, none failed, but the middle answer took 3.9 s and the slowest twentieth 5.5 s. The test server handles about 23
requests a second because it has one database connection and shares its processor with the test. **This doesn't tell us what Neon and Vercel can carry.** That needs a test on a Neon copy.

## Phones and accessibility

- Every student page signed out at 1280 px and signed in at 360 px dark; every School Box online page at 360, 768 and 1024 px; Super Admin at 360 px. Nothing is too wide.
- axe-core against WCAG 2.2 A and AA on every screen the scripts photograph. It found three problems, all fixed and checked again on the student pages:
  a tab setting placed on the whole page, low contrast on "Languages of Nigeria" (2.86, needs 4.5), and a code box the keyboard couldn't scroll.
- The first Tab offers to skip the menu, and Tab works on every student page.

**Not checked:** a real screen reader, a real phone, Safari or Firefox, real printing. Automatic checks find only some accessibility problems.

## Still open

- The student table on a phone scrolls sideways to reach "Left school".
- Four moderate `npm audit` warnings remain in build tools, which aren't shipped. What schools install has none (finding 11).
- Occasional 25 second stalls opening the live site from the owner's PC were seen earlier. Not reproduced here, cause unknown.
- Online JAMB mocks have about 67 to 86 questions, depending on the subjects, not 180, until a teacher approves more.
