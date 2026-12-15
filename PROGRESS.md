# GradePath progress (checkpoint log)

Read this first when resuming, then STATUS.md and PLAN.md, then `git status` and `git log --oneline -10`.

## Current position
- **Branch:** `feat/phase-3-school-box` (local only; branched from `feat/phase-2-money-retention` @ `ba520c5`)
- **Phase 2 branch:** `feat/phase-2-money-retention` (local only)
- **Phase 1:** complete on `feat/phase-1-exam-core` (8 commits, local only; merged into Phase 2)
- **Phase 2:** in progress. Tasks 1–3 done; task 4 (billing) partly done: grace period shipped, weekly plan + pause/resume blocked on owner decisions. Task 5 (week-ahead email) done. Task 6 (For schools page) done; booking closed until the contact is set. Task 7 (free-tier limits) done. Task 8 (weekly ₦500 plan) done.
- **Phase 3:** in progress. Slices (a) schema, (b) exam server and (c) student web client done. School Box: 30 tests (`cd school-box && npm test`). Slices (a)–(d) done.
- **Last checks:** `npm run lint` 72 files OK · `npm test` 85 pass / 0 fail · `npm run build` 48 files · School Box 30 pass
- **Push/PR:** still blocked (git proxy 403, no write access to `codeWithGojo/GRADE-PATH`). Both branches are local only.

## Done
- [x] Phase 1: everything in STATUS.md (bank, frequency engine, CBT, library, landing quick wins, lint)
- [x] Phase 2 / task 1: weakness engine. `frequency.revisionTasks` sends weak topics (hot first) from each finished mock or practice set
      into next week's Study Room plan, on the least-busy days, without duplicates (`cbt-ui.js` `planRevision`).
      Also fixed: hot-topic coverage is now judged per subject (it was across all subjects).
- [x] Phase 2 / task 2: `retention.js` (streak with one automatic freeze per Mon–Sun week, weekly-goal pace, nearest-exam
      countdown with on-track flag) + Overview strip `#home-streak` (`app.js` `renderStreak`). Tests: `test/retention.test.mjs`.
- [x] Phase 2 / task 3: share card for mocks and practice sets (`cbt.shareCard` + `cbt-ui.js` `drawCard`), 1080×1920 PNG,
      Web Share with download fallback, always labelled practice. Also fixed a pre-existing ReferenceError in the CGPA share card (`grades.js`).
- [x] Phase 2 / task 4a: billing grace period. `server/entitlement.mjs` (active / grace / expired), `BILLING_GRACE_DAYS` (default 3),
      `billing.summary` returns `access` + `graceUntil`, Account page explains grace. Unit tests + extended `test/server.test.mjs` flow.
- [x] Phase 2 / task 5: Sunday week-ahead email. `server/digest.mjs` (pure `weekAhead`, `createChannels` email + WhatsApp stub,
      `sendWeekAhead`), opt-in `PUT /api/account/week-ahead` stored in `study_profile.weekAhead` (no schema change, off by default,
      needs verified email), Account toggle, `scripts/send-week-ahead.mjs [--dry-run] [--today=]`. Not scheduled (owner decision).
- [x] Phase 2 / task 6: `#schools` "For schools" page (School Box described as in development, no prices). "Book a free mock day"
      builds a pre-filled email (`schools.js` `bookingLink`, tests in `test/schools.test.mjs`); nothing stored. Button stays disabled
      ("Booking opens soon") until `SCHOOL_CONTACT` in `schools.js` is set. Linked from app nav (You), landing header and footer.
- [x] Phase 2 / task 7: free-tier limits (`quota.js`, `GP.useQuota`): 1 CBT mock per Mon–Sun week, 3 practice sets per local day
      (Practice page, exam-prep sets, library sets); due-mistake review is exempt; Plus (incl. grace) unlimited. Counted at start,
      only after the mock/set is valid. Client-side only (offline-first), so it is a nudge, not tamper-proof.
- [x] Phase 2 / task 8: weekly Exam Sprint plan, ₦500/week (TEST). `createBillingPlans` in `server/billing.mjs` runs one instance per
      plan over the same tables (no schema change); `PAYSTACK_WEEKLY_PLAN_CODE`; 7-day periods; one plan at a time; monthly stays
      default. Account page plan choice (prices from server config). Tests: `test/billing-weekly.test.mjs`.

## Exact next step
1. If repo access is granted: push both branches (`feat/phase-1-exam-core` first), open the Phase 1 PR, then the Phase 2 PR when Phase 2 is done.
2. Phase 3 on a new branch `feat/phase-3-school-box` (branched from `feat/phase-2-money-retention`). First slice:
   a. DONE: `school-box/src/schema.js` (sqliteSchema + pgSchema), `src/db.js`, `drizzle/0000_init.sql`, `test/schema.test.js`.
      Run School Box tests with `cd school-box && npm test`. Regenerate migrations with `npx drizzle-kit generate`.
   b. DONE: `src/exam-service.js` (sessions, per-student shuffle, device lock + invigilator reset, instant answers,
      cbt.js scoring, outbox, ranking) and `src/server.js` (Express on 0.0.0.0:3000: /api/login, /api/session/start|answer|submit,
      /api/health; PIN brute-force limit). Clock: real time while the box runs; outages found via a persisted heartbeat are not
      charged (`meta` table, `drizzle/0001_meta.sql`). Run: `cd school-box && npm start` (SCHOOL_BOX_DB, PORT env vars).
      Note: the box loads `../../cbt.js` and `../../bank.js` from the repo root; packaging (slice e) must copy them in.
   c. DONE: student page served at `/` (`school-box/public/`: index.html, student.css, student.js; shared `/lib/bank.js`,
      `/lib/cbt.js`). Sign in (ID + PIN), exam list (`GET /api/exams`), tabs, grid, passages, maths, A–D/N/P/S keys,
      resume after refresh, answer queue that survives Wi-Fi drops, submit. Strict CSP. Passages are stored with each
      question (`addQuestions(list, passages)`). E2E test `test/student-ui.test.js` (skips without Playwright).
   d. IN PROGRESS. Done: service layer (`addStaff`/`staffLogin`, change log, pause/resume exam or student, extend,
      close, `reportActivity`, `liveView`; migration 0002; `test/invigilation.test.js`).
      DONE: staff HTTP API with role checks (`/api/staff/*`), `src/create-staff.js` (first admin, run on the box),
      templates (`TEMPLATES`, `createExamFromBank`), student activity ping + paused state, staff page `public/admin.html`
      (create exam, live room with pause/extend/reset/close, results + print). Tests: staff-api, invigilation, admin-ui.
      DONE: bulk student import from .xlsx (every sheet; sheet name = class) or CSV, generated login IDs + PINs,
      printable login cards (PINs shown once), PIN reset, student list (`src/import.js`, `importStudents`, admin page
      Students section; `test/import.test.js`, admin-ui import test).
      LEFT FOR LATER in (d): question import from Excel/Word (needs a question-sheet format decision).
      Original slice (d) scope: staff login + roles, admin API (create exam from templates, open/pause/extend, live invigilator view,
      reset login, results), bulk student import from Excel with printable login cards.
   e. NEXT: Electron shell (admin window: start/stop, LAN address + QR, backup) and electron-builder NSIS; SCHOOL_BOX_SETUP.md.
   f. Sync: push outbox results to the cloud API when online (needs the cloud endpoint + schema: owner approval).
3. Still blocked: pricing section (Q5), pause/resume (Q8 schema), Sunday email scheduling (Q10), mock-day contact (Q11).

## Owner decisions (15 Dec 2026)
- Q2 Drizzle: **adopt Drizzle** for the schema shared by School Box (SQLite) and cloud (Neon).
- Q7 Weekly Exam Sprint TEST plan: **₦500/week** (50,000 kobo). Monthly stays ₦1,000.
- Q9 Free tier: **1 JAMB CBT mock per week + 3 practice sets per day**, then the paywall.
- Phase 3: **start now** on `feat/phase-3-school-box` while the other Phase 2 answers are pending.

## Owner decisions (15 Dec 2026, later)
- Question import: **approved** with one row per question: Subject, Topic, Question, A, B, C, D, Answer, Explanation.
- Cloud sync of School Box results (new Neon tables): **OK, but later**.
- Open questions 5, 8, 10, 11: **later**.
- Owner will upload the work via a zip (no push access from this session).

## Open questions (waiting on owner)
1. Who writes or licenses the roadmap's 500 JAMB questions?
2. Adopt Drizzle now or in Phase 3?
3. Show the frequency tools publicly on sample papers, or hide them until licensed data arrives?
4. Full KaTeX (~280 KB) or keep the built-in maths renderer?
5. Confirm the naira pricing copy before the Phase 2 pricing section.
6. Is keeping mock history in its own localStorage key (`gradepath-cbt-history`) OK until account sync exists?

7. Weekly plan price: the roadmap says ~₦300–500/week. What exact amount should the Paystack weekly TEST plan use?
8. Pause/resume needs Paystack's subscription `email_token` stored (new column on `subscriptions`), a production schema change.
   OK to add migration 004 for it? (Paystack has no native pause; pause = disable, resume = enable, which restarts billing.)
9. Free tier limits: how many practice questions or mocks per day/week should free accounts get before the paywall?

10. Schedule the Sunday email how? (Vercel Cron calling a protected endpoint, or a cron job on the host running
    `npm run`-style `node scripts/send-week-ahead.mjs`.) Also: which WhatsApp provider, if any, and when?
11. Contact address (email or WhatsApp number) for "Book a free mock day" on the For schools page?

- Owner chose (15 Dec): finish Phase 3 before Phase 4. Owner's PC is not yet shared via Remote Control; pushing is still
  blocked. A git bundle of all three branches was sent to the owner to push from their own machine.

## Resets / reverts
- None so far.

## Fixes after the fact
- Phase 1 new files were missing from the local Node server's `staticFiles` list (`server.mjs`), so `npm start` 404'd them.
  Fixed on `feat/phase-1-exam-core`; `test/assets.test.mjs` now checks build, service worker and server lists against `index.html`.
