# GradePath updates (17 Dec 2026, site redesign + security fixes)

This zip is the complete GradePath project with Phases 1, 2 and part of 3 applied on top of the current
`main` (commit `3c69a01`). Since the last zip: Nigerian History study notes, 8 new stories, draft Hausa/Igbo/Yorùbá courses, and a "Set by your school" question label. Also: School Box question import from Excel/CSV with a template. School Box desktop app (Electron), Windows installer via GitHub Actions, and SCHOOL_BOX_SETUP.md. Site redesign: every page has its own address (/nigerian-history, /formulas, /jamb-cbt …), AI Testing Lab replaces the Coding Lab, 31 History stories (incl. Urhobo, Isoko, Ogoni, Ikwerre) with maps and diagrams, 44 formulas, 50 project ideas, a living Study Pal, a redesigned Account page and a fixed phone calendar. Also fixes an empty Formula page from the previous zip. Also today: security fixes (per-account login limit, HTTPS-only header, School Box sign-ins expire after 12 hours). Expected tests: 98 (root) + 40 (School Box).
The full history lives in the git branches `feat/phase-1-exam-core`, `feat/phase-2-money-retention` and
`feat/phase-3-school-box`; this zip is the final state of `feat/phase-3-school-box`, which contains all three.

## How to upload
**Recommended:** do not upload to `main` directly. Create a branch (e.g. `feat/phases-1-3`), replace the repo's
files with the contents of this zip's `GRADE-PATH/` folder, commit, push, and open a pull request into `main`.
- Keep the repo's own `.git` folder; the zip has none.
- Do not add `node_modules/`, `dist/`, `.env` or any `*.sqlite` file (all ignored by `.gitignore`).
- After uploading: `npm ci && npm run lint && npm test && npm run build` (root), and
  `cd school-box && npm ci && npm test` (School Box). Expected: lint OK, 98 + 40 tests pass, 57 files and 16 pages built. Optional: `npm run smoke` opens every page in a browser (needs Playwright).
- Vercel deploys only from `main`; merging the PR is what publishes the website changes.

## What's new
### Phase 1: exam core + design (done)
- Question bank schema with source/review labels (`bank.js`), original labelled sample questions (`bank-content.js`)
- Topic-frequency engine: hot topics, topic-by-year heat strip, repeats, cross-exam, priority list (`frequency.js`)
- JAMB CBT mock (`#cbt`): 4 subjects, 2 h, grid, calculator, A–D/N/P keys, autosave, resume, /400 (`cbt.js`, `cbt-ui.js`)
- Question library (`#library`): browse by exam/year/subject/topic; practise by year, topic, mixed, timed
- Homepage: "Pass your exam or hit your CGPA target.", live mini GPA calculator, sticky mobile button,
  brighter red, text visible immediately, shorter page + More tools grid
- Fix: the local Node server did not serve new files; `test/assets.test.mjs` now guards all three file lists

### Phase 2: money + retention (mostly done)
- Weakness engine: weak, frequently tested topics go into next week's plan after each mock
- Streak with weekly freeze, weekly-goal pace and exam countdown on the Overview page (`retention.js`)
- Shareable mock-score card for WhatsApp status
- Paystack (TEST only): ₦500/week Exam Sprint + ₦1,000/month, grace period after a failed renewal
  (new env vars: `PAYSTACK_WEEKLY_PLAN_CODE`, `BILLING_GRACE_DAYS` — see `.env.example`)
- Free tier: 1 JAMB mock per week + 3 practice sets per day (`quota.js`)
- Sunday "week ahead" email: opt-in toggle + `scripts/send-week-ahead.mjs` (not scheduled yet)
- "For schools" page (`#schools`); mock-day booking stays closed until `SCHOOL_CONTACT` in `schools.js` is set
- Fix: CGPA share card crashed when a projected CGPA was shown

### Phase 3: GradePath School Box (in progress) — new folder `school-box/`
- Shared Drizzle schema for SQLite (box) and Postgres (cloud), migrations in `school-box/drizzle/`
- LAN exam server (`npm start` in `school-box`, port 3000): student page at `/`, staff page at `/admin.html`
- Students: ID + PIN sign-in, own question order, one device each, answers saved instantly, Wi-Fi-drop queue,
  resume after refresh or power cut (outage time not charged)
- Staff: roles, exam templates, live invigilation (pause, extend, reset login, close), results + print,
  Excel/CSV student import with printable login cards, PIN reset, change log
- First admin: `cd school-box && node src/create-staff.js --id ADMIN-1 --pin 123456 --name "Your Name" --role admin`

## What's left
### Phase 3 (School Box)
1. Question import from Word (.docx) only — Excel/CSV import is done
2. Desktop app: DONE (Electron control panel, QR code, USB backups, Windows installer built by the "School Box Windows installer" GitHub Action). Left: code signing, auto-update
3. Reports: item analysis, topic heatmap per class, report cards, printable slips with QR, Excel/PDF exports
4. WAEC-style mock: theory printed, teacher marking screen, predicted grades
5. Operations: auto-backup, USB question packs/updates, signed offline licence, white-label, tutorial-centre mode
6. Cloud sync of results (approved for later; needs new Neon tables)

### Phase 2 leftovers (waiting on owner decisions, marked "later")
- Pricing section copy (Q5), Paystack pause/resume (Q8: schema change), Sunday email scheduling (Q10),
  mock-day booking contact (Q11)

### Phase 4 (not started)
- WAEC/NECO track: theory practice + marking guides, AI theory marking (labelled estimate), practicals guides,
  English tools, A1–F9 grade predictor, 5-credits tracker, timetable countdown, subject combination checker
- Parent dashboard and weekly reports; Study Pal launch; school SEO pages; referrals, study groups,
  low-data mode, PWA install prompt, accessibility audit, analytics

### Content (owner)
- 500+ JAMB questions written or licensed (only labelled samples are included)
- Teacher review of questions, historian/teacher review of History and Formula drafts

Details: `STATUS.md` (every roadmap item with file references), `PROGRESS.md` (checkpoint log), `PLAN.md`.
