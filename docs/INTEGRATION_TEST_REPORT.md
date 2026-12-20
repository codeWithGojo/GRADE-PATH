# Integration test report

Updated per stage. "Passing tests" here means the code works against the databases and flows named; it is **not** a
claim of production readiness. Production has not been migrated or switched on (see each phase doc).

## Stage A: Phase 3 School Box sync (20 Dec 2026, branch `feat/saas-phase-3-school-box-sync`)

### Automated

| Suite | Result | What it covers |
|---|---|---|
| `npm run lint` | 124 files, 0 failed | Syntax of every JS file |
| `npm test` (web) | 131 pass, 0 fail | Includes the suites below |
| `test/devices.test.mjs` | 11 pass | Code issue permissions; register once; client school id ignored; wrong/expired code; invalid secret; accepted / duplicate / conflict / rejected; batch retry; batch id reuse 409; revoke; suspended school (device and staff) and school cannot unsuspend itself; RLS on device tables across schools |
| `test/school-api.test.mjs` | 3 pass | Same flow over HTTP: create school, issue code, register, status, sync, results, history, revoke → 401 `revoked`; CSRF on school routes; 503 when school features are off |
| `test/gateway.test.mjs` | 2 pass | Gateway passes school/device paths and the `Authorization` header; rejects look-alike paths |
| `test/tenancy.test.mjs` | 13 pass | Every migration from 004 on rolls back newest-first and re-applies |
| School Box `npm test` | 52 pass, 5 skipped, 0 fail | Includes `test/cloud-sync.test.js` (5): a real box (SQLite file) against a real GradePath server (HTTP + PGlite): link with encrypted secret, offline exams queue, reconnect uploads, resend after crash counts duplicates, restart keeps link and queue, refused result kept with reason then retried, revoked box stops and can relink |
| `npm run build` | 60 files, 16 pages | Static build |

Skipped: the School Box Electron window test (needs Playwright, not installed on this PC), and Linux/CI-only tests.

### Manual (local, test data only)

- School Box control panel (`desktop/panel.html`) in a browser with a stand-in bridge: wrong code shows the cloud's
  message; linked state shows school, box, last sync, counts, refused result with reason; Retry and Unlink appear.
- Web page on a local server backed by PGlite: signed out → "Sign in"; signed in → create school; Add a School Box shows
  the code once; a real School Box database linked with that code uploaded 2 results, and the page then listed the box
  as linked (version, last upload) and both results.

### Not tested

- Against Neon itself (no Neon branch used); production role and grants.
- The packaged Electron app with `safeStorage` on Windows (the encryption hook is unit-tested with a stand-in).
- Many boxes syncing at once; very large batches on Vercel (function body limit 4.5 MB; batches are ≤100 results).

## Phase 2: school records core (20 Dec 2026, branch `feat/saas-phase-2-school-core`)

| Suite | Result | What it covers |
|---|---|---|
| `npm run lint` | 126 files, 0 failed | |
| `npm test` (web) | 136 pass, 0 fail | Includes the suites below |
| `test/school-core.test.mjs` | 4 pass | Sessions/terms/current term, class levels, duplicates; bulk students all-or-nothing with row numbers, enrolment, moves, leaving; invites (email match, single use, admin invites owner-only, revoke), teacher sees only their classes and no staff emails, removing a teacher clears links; another school can't read or change Alpha's rows even with Alpha's ids, and RLS blocks a direct insert into Alpha |
| `test/school-api.test.mjs` | 4 pass | The same over HTTP, plus roster contents (only placed students, only four fields) and results linked to a cloud student only when that student belongs to the school |
| `test/tenancy.test.mjs` | 13 pass | 004–006 roll back newest-first and re-apply |
| School Box `npm test` | 53 pass, 5 skipped | Adds the roster test: nothing before a current term; new students get cards once; an existing box student with the same login ID is linked and keeps their PIN; re-running changes nothing; a result uploads linked to the cloud student |
| `npm run build` | 60 files, 16 pages | |

Manual (local server on PGlite, test accounts): created a school, session, term (made current), class, subject; a pasted
list with a bad class was refused with the row named, then the fixed list added 3 students; invited a teacher, who
registered with that email, joined with the code, and saw the read-only view with no students (no class yet). Box window:
class-list status line and **Print login cards** checked with a stand-in bridge (printing stubbed).

Not tested: Neon; Electron printing of login cards on the packaged app; 2,000-student imports for speed.
## Phase 4: academic management (20 Dec 2026, branch `feat/saas-phase-4-academics`)

| Suite | Result | What it covers |
|---|---|---|
| `npm run lint` | 131 files, 0 failed | |
| `npm test` (web) | 146 pass, 0 fail | Includes the suites below |
| `test/results-calc.test.mjs` | 4 pass | Ordinals (11th–13th, 21st…), grade boundaries, shared positions (1, 1, 3), band checks, a worked class with ties, missing marks, an archived assessment ignored, class statistics |
| `test/academics.test.mjs` | 5 pass | Scheme must total 100 and is admin-only; score limits, decimals, students outside the class refused; subject teacher vs form teacher vs unassigned teacher; box marks scaled, typed marks kept unless overwrite; broadsheet and report card figures; comments rules; locking blocks the app and a direct SQL update (trigger); another school sees nothing |
| `test/school-api.test.mjs` | 5 pass | Adds the Phase 4 routes over HTTP, including 403 for outsiders and 409 when locked |
| `test/tenancy.test.mjs` | 13 pass | 004–007 roll back newest-first and re-apply |
| `npm run build` | 61 files, 16 pages | |

Manual (local server on PGlite, test accounts, browser pane): school with SS2 Gold, Mathematics and English, 3 students,
scheme 20/20/60; a School Box "Week 3 test" upload brought into 2nd CA (17, 11, 19 of 20, matching the Maths section);
a typed edit saved and the total updated; broadsheet positions and averages checked by hand; Ada's report card with
comments and attendance; publish, a save from the stale sheet refused, unlock re-enabled the sheet.

Not tested: the printed report card on paper (print layout only seen in code, not in a print preview); Neon; large
classes (e.g. 60 students × 15 subjects) for speed.
