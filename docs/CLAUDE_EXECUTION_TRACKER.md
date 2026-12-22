# Execution tracker (22 Dec 2026)

Branch `feat/upgrade-1-school-box`, from `main` @ `6526432`. Committed locally. **Not pushed, merged or deployed.**

Percentages are judgement, not measurement: how much of the brief is built *and* tested. Nothing is 100% while something is still to do.

| # | Workstream | % | Main files | Tests | Still to do or blocked |
|---|---|---|---|---|---|
| 1 | Neon readiness and security | 70 | `docs/NEON_*`, `DATABASE_BACKUP_AND_RECOVERY.md` | Restore drill, catalog checks, attack tests | **NO-GO.** Snapshots, branch protection, live role and Vercel settings need the owner |
| 2 | School Box redesign | 90 | `school-box/public`, `desktop`, `DESIGN.md` | 68 pass, real desktop app included | Invigilators have no reset-PIN button; no screen-reader session; most inspiration sites not studied |
| 3 | School Box themes | 95 | `theme.js`, `theme.css` | Contrast on 40 pairs, both themes | Try on real lab PCs |
| 4 | Copied password fix | 95 | `school-box/src/credentials.js` | `pin-sign-in.test.js` | Owner to confirm on the PC where it failed |
| 5 | School management | 85 | `server/{admissions,attendance,timetable,coursework,school-finance,school-portal}.mjs`, `school-ops-ui.js` | `school-operations`, `institution-api`, browser test | Files kept in Postgres; no part-day attendance or cover lessons |
| 6 | CBT centres | 80 | `server/centres.mjs`, `centre-ui.js` | `centres`, `institution-api`, browser test | Theory marking, online candidate payment, results correction |
| 7 | Billing | 75 | `server/institution-billing.mjs`, `plans-ui.js` | `institutions`, browser test with a pretend Paystack | Owner's prices; a run in Paystack test mode; daily reminder job; tax |
| 8 | Organisations | 80 | `server/organisations.mjs`, `plans-ui.js` | `institutions`, browser test | Handing an organisation to a new owner has no screen |
| 9 | Student and parent portals | 85 | `student-ui.js`, `server/school-portal.mjs` | `school-operations`, browser test | Online fee payment |
| 10 | CBT reliability | 65 | `cbt.js`, `centre-ui.js`, `school-box/src` | Offline, resend and refresh in a browser; School Box suite | Theory marking; a full-hall trial; load test |
| 11 | Notifications and integrations | 50 | `server/digest.mjs`, `docs/CBT_RELIABILITY_AND_INTEGRATIONS.md` | Email with a pretend sender | WhatsApp and SMS are stubs; email and Paystack are off in production |
| 12 | Enterprise readiness | 40 | `docs/ENTERPRISE_READINESS.md` | — | Load test, alerts, retention, penetration test, legal review |

## Test evidence (22 Dec 2026)

| Check | Result |
|---|---|
| `npm run lint` | 171 files, 0 failed |
| `npm test` | 216 of 216 pass, none skipped |
| `school-box` tests | 67 pass; the desktop-app test is skipped unless `SCHOOL_BOX_E2E=1`, and passes when run that way |
| `npm run build` | 69 files, 21 pages |
| `scripts/smoke-pages.cjs` | 21 pages, 0 errors |
| `scripts/e2e-institutions.mjs` | Every step passes, for each role, plus phone width and dark theme |

## Bugs the browser test found and fixed

Maths shown as raw code and diagrams missing in the exam hall (now covered by a full mathematics paper).
The word "null" on screen; panels not refreshing after a payment; student billing catching school payments; staff "on leave" and
document "refuse" sending values the database rejects; a `<base>` tag that logged an error on every page.
