# GradePath roadmap status

Source of truth: "GradePath product roadmap" (Claude Doc). Audited 15 Dec 2026 against `main` @ `3c69a01`; Phase 1 rows updated for branch `feat/phase-1-exam-core`.
Status words: **Done** (built and tested), **Partial** (some of it exists), **Not started**.

## GradePath 2.0 (school ERP and separate Super Admin)

| Item | Status | Where |
|---|---|---|
| Windows apps 0.3.12: the new study tools, and pages that no longer stay on "Loading…" | Released 2 Jan 2027 (0.3.12); branch `feat/phase-51-windows-0.3.12` not merged, so the website lacks the two page fixes | `PROGRESS.md` |
| Phase 51: stand-ins, deadlines, reminders and reports for money approvals (migration 032) | Built and tested on `feat/phase-51-approval-timing`; pull request 40; migration 032 in production since 2 Jan 2027 | `docs/APPROVAL_TIMING.md` |
| Phase 52: Android app 1.1.0, slide to pay for Plus and an Updates page | Built and tested in a browser on `feat/phase-52-app-pay-updates`; not merged or released; needs Paystack test keys | `docs/MOBILE_APP.md` |
| Phase 47: academic intelligence: JAMB Challenge Mode, course notes and roadmap, solver, diagrams, illustrations, past-question analysis, saved items, search | Merged (pull request 36) and live since 2 Jan 2027; no database change; AI parts wait for the key | `PROGRESS.md` |
| Phase 45: approval limits by amount, role, kind and campus (migration 030) | Merged and live since 27 Dec 2026 (pull request 34, `bbec455`), with migration 030 in production; schools see it once school accounts are on | `docs/APPROVAL_LIMITS.md` |
| Phase 42: School Box 0.3.11 with the new design, the 7,045 bank questions and a quicker start | Released 27 Dec 2026 (0.3.11) and merged to `main` | `GradePath-Question-Bank/reports/tracker.md` |
| Phase 41: Windows apps 0.3.10, with quick Stop and shared-computer answers fixed | Released 27 Dec 2026 (0.3.10) and merged to `main` | `PROGRESS.md` |
| Phase 35: School Box apps redesigned, with springs on Motion | Merged to `main` and live on the website since 27 Dec 2026; in the Windows apps from 0.3.11 | `DESIGN.md`, `docs/MOTION.md` |
| Phase 39: daily locked copy outside Neon, daily plan reminders | Merged to `main` 26 Dec 2026; **not running** until the owner sets it up | `docs/DATABASE_BACKUP_AND_RECOVERY.md` |
| Phase 38: put an exam backup back from the School Box window | Built and tested on `feat/phase-38-exam-restore`; merged to `main` 26 Dec 2026, released in 0.3.10 | `docs/CBT_RELIABILITY_AND_INTEGRATIONS.md` |
| Phase 37: exam answers kept safe in School Box | Built and tested on `feat/phase-37-exam-safety`; merged to `main` 26 Dec 2026, released in 0.3.10 | `docs/CBT_RELIABILITY_AND_INTEGRATIONS.md` |
| Phase 36: GradePath 3.0 audit | Done on `feat/phase-36-audit`; merged to `main` 26 Dec 2026 | `docs/GRADEPATH_3_AUDIT.md` |
| Phase 34: home page leads with students until schools can sign up | Merged to `main` 26 Dec 2026; not yet in the Windows apps | `docs/LANDING_SECTIONS.md` |
| Phase 40: final year projects lead to Dev Boyz | Merged to `main` 26 Dec 2026 | `projects.js` |
| Phase 33: Android app on the download page | Merged to `main` 26 Dec 2026. Version 1.0.0 is published | `docs/DOWNLOADS.md` |
| Phase 28: GradePath Mobile (Android and iPhone) | Built on `feat/phase-28-mobile` and tested in a browser; builds for Android and the iPhone simulator on GitHub; not tried on a phone; not live | `docs/MOBILE_APP.md` |
| Phase 31: Study Room split, formulas by topic, Study Pal coming soon | Live on the website since 26 Dec 2026; not yet in the Windows apps | `docs/UI_AUDIT.md` |
| Phase 30: every screen audited and simplified | Live and released (0.3.9) since 26 Dec 2026 | `docs/UI_AUDIT.md` |
| Phase 29: animations throughout, on Motion | Live and released (0.3.9) since 26 Dec 2026 | `docs/MOTION.md` |
| Phase 26: school-first website, School Box download code, Student update button, practice mock, BECE | Live and released (0.3.8) since 25 Dec 2026; School Box download closed until its code is set | `docs/LANDING_SECTIONS.md`, `docs/DOWNLOADS.md` |
| Phase 25: redesign, loading shapes, messages, 404 pages, contact links | Merged and live since 25 Dec 2026; in Windows apps 0.3.7 | `DESIGN.md`, `docs/DESIGN.md` |
| Phase 1: audit and plan | Done | `docs/ERP_AUDIT_AND_PLAN.md` |
| Phase 2: roles, campuses, departments, modules, activity log | Done, merged and live; migrations 014 and 015 in production since 23 Dec; school accounts still off | `docs/ROLES_AND_CAMPUSES.md` |
| Phase 3a: programmes, courses, semesters, CGPA, own names | Done, merged and live since 24 Dec (migration 016); school accounts still off | `docs/PROGRAMMES_AND_COURSES.md` |
| Phase 3b: results approval | Done, merged and live since 24 Dec (migration 017); school accounts still off | `docs/RESULTS_APPROVAL.md` |
| Phase 3c: school finance | Done, merged and live since 24 Dec (migration 018); school accounts still off | `docs/SCHOOL_FINANCE.md` |
| Phase 4: Super Admin as a separate app | Done and merged 24 Dec (migration 019); the separate app is live with its settings (24 Dec), the owner signs in with a password alone until launch | `docs/SUPER_ADMIN.md` |
| Phase 3d: leave, workload, salaries, payroll | Live since 24 Dec 2026, with migration 020; school accounts off | `docs/STAFF_AND_PAYROLL.md` |
| Phase 3e: School Box online app | Live since 24 Dec 2026, with migration 021; school accounts off | `docs/SCHOOL_BOX_ONLINE.md` |
| Phase 5: JAMB run by a school | Live since 24 Dec 2026, with migration 022; school accounts off; online mocks are short of questions | `docs/JAMB_SCHOOLS.md` |
| Phase 6: isolation, load, phones, accessibility | Live since 24 Dec 2026, with migrations 020 to 023 | `docs/QUALITY_REPORT.md` |
| Phase 8: private memberships and accounts | Built and tested on `feat/phase-8-membership-privacy`; merged and live, migration 024 in production, both since 24 Dec 2026 | `docs/RELEASE_024.md`, `docs/MASTER_PROMPT_AUDIT.md` |
| Phase 9: double-entry accounting | Built and tested on `feat/phase-9-accounting` (migration 025); live since 24 Dec, for schools once school accounts are on | `docs/ACCOUNTING.md`, `docs/RELEASE_025.md` |
| Phase 10: Approval Centre | Live since 24 Dec 2026, no database change; school accounts off | `docs/APPROVAL_CENTRE.md` |
| Phase 11: Document Centre | Built and tested on `feat/phase-11-document-centre` (migration 026); live since 24 Dec 2026, hidden until school accounts are on | `docs/DOCUMENT_CENTRE.md`, `docs/RELEASE_026.md` |
| Phase 12: search, and one design everywhere | Built and tested on `feat/phase-12-global-search`; live since 24 Dec 2026 | `docs/SEARCH.md`, `docs/DESIGN.md` |
| Phase 13: import and export (Excel and CSV) | Built and tested on `feat/phase-13-import-export` (migration 027); live since 24 Dec 2026, hidden until school accounts are on | `docs/IMPORT_EXPORT.md` |
| Phase 14: growth in Super Admin, old values in the activity logs | Built and tested on `feat/phase-14-growth-and-history` (no migration); live since 24 Dec 2026, the school log hidden until school accounts are on |
| Phase 15: school trends, fees by programme | Built and tested on `feat/phase-15-school-trends` (no migration); live since 24 Dec 2026, hidden until school accounts are on | `docs/TRENDS.md` |
| Phase 16: staff notifications and choices, arranging Today | Built and tested on `feat/phase-16-staff-choices` (migration 028); live since 24 Dec 2026, hidden until school accounts are on | `docs/STAFF_CHOICES.md` |
| Phase 17: "under review" step for new schools | Built and tested on `feat/phase-17-school-review` (migration 029); live since 24 Dec 2026 | `docs/SUPER_ADMIN.md` |
| Phase 18: faster loading on slow connections | Built and tested on `feat/phase-18-faster-loading`; live since 24 Dec 2026 | `docs/PAGE_LOADING.md` |
| Phase 19: School Box and GradePath Student 0.3.3 for Windows | Released 24 Dec 2026 with tag `school-box-v0.3.3` | `docs/STUDENT_APP_AND_BRANDING.md` |
| Phase 20: practice school for trying School Box online, and the right class position on a student's own page | Live since 25 Dec 2026 | `docs/SCHOOL_BOX_ONLINE.md` |
| Phase 21: design pass, Settings, school management in School Box for Windows, Super Admin app | Live and released (0.3.4) since 25 Dec 2026 | `docs/DESIGN_PASS.md`, `docs/WINDOWS_APPS.md` |
| Phase 22: education modes chosen in Settings, separate records for each, My courses for University | Live since 25 Dec 2026; Windows apps wait for 0.3.5 | `docs/EDUCATION_MODES.md` |
| Phase 7: release | Released 24 Dec 2026; a real sign-in is still to be checked | `docs/RELEASE_020_023.md`, `docs/COMPLETION_REPORT.md` |
| Phase 23: school management on the School Box computer, no sign-in | Released in School Box 0.3.5 on 25 Dec 2026 | `docs/SCHOOL_ON_THIS_PC.md` |

## Study notes, School Box 0.3.2, GradePath Student and school branding (branch `feat/study-notes`, merged and live)

| Item | Status | Where |
|---|---|---|
| Study notes: 423 topics in 16 of 25 JAMB subjects | Done as drafts; needs teacher review | `notes/`, `/study-notes` |
| Notes for Arabic, Art, French, Hausa, Home Economics, Igbo, Music, PHE, Yoruba | Not started | |
| Formula library by topic, 82 calculators, physics and chemistry laws | Done | `formulas-more.js`, `notes-ui.js` |
| Nigerian History: 53 stories | Done as drafts; needs a historian's review | `history-modern.js` |
| GradePath Student app for Windows | Done; released with tag `school-box-v0.3.2` | `docs/STUDENT_APP_AND_BRANDING.md` |
| School badge, name and colour in School Box and the student app | Done; needs an active plan | `docs/STUDENT_APP_AND_BRANDING.md` |
| School badge on the website | Built in phase 3e; needs migration 021 | `docs/SCHOOL_BOX_ONLINE.md` |

## Self-Practice Centre (branch `feat/self-practice-centre`, pull request 30, merged and live)

| Item | Status | Where |
|---|---|---|
| Practice sets, timer, results, mistakes, bookmarks, performance | Done; works on the device without an account | `docs/PRACTICE_CENTRE.md` |
| Sync across devices | Done; tables in production since 23 Dec; not yet tried with a real account | `server/practice.mjs` |
| School and class leaderboard | Done; also needs school accounts switched on | `server/practice.mjs` |
| Global leaderboard | Not built, on purpose | `docs/PRACTICE_CENTRE.md` |

## Public demo dashboards (branch `feat/demo-dashboards`, not merged)

| Item | Status | Where |
|---|---|---|
| Student and parent demos with sample data | Done | `/demo/student`, `/demo/parent`, `demo.js`, `demo-data.js` |
| Live Parents page in the same layout, with targets | Not started | `parents-ui.js` |

## School Box study tools (merged, pull request 28)

| Item | Status | Where |
|---|---|---|
| Study room (site tools offline, saved per student) | Done | `docs/SCHOOL_BOX_STUDY_ROOM.md` |
| Study assistant | Done; needs an OpenAI key for live AI | `school-box/src/assistant.js`, `server/tutor-core.mjs` |
| Results by subject and corrections | Done | `school-box/public/admin.js` |
| Installer download page | Done | `/download`, `server/downloads.mjs` |
| New installer with these features | Released with tag `school-box-v0.3.0` | version 0.3.0 |

## Upgrade of 22 Dec 2026 (branch `feat/upgrade-1-school-box`, not merged)

| Item | Status | Where |
|---|---|---|
| School Box redesign, themes, copied-PIN fix | Done | `DESIGN.md`, `docs/SCHOOL_BOX_AUTHENTICATION_FIX.md` |
| School management | Done, small gaps | `docs/SCHOOL_OPERATIONS.md` |
| Independent CBT centres | Done for objective exams | `docs/CBT_CENTRES.md` |
| Plans and organisations | Built; prices and Paystack test run needed | `docs/INSTITUTIONAL_BILLING.md` |
| Student and parent portals | Done | `docs/SCHOOL_OPERATIONS.md` |
| WAEC theory marking, WhatsApp, SMS, load test | Not started | `docs/CBT_RELIABILITY_AND_INTEGRATIONS.md` |
| Production | **NO-GO** until the owner's items are closed | `docs/NEON_PRODUCTION_READINESS_AUDIT.md` |

## Stack (as found)

| Concern | What the repo uses |
|---|---|
| Framework | None. Plain HTML/CSS/JS, IIFE modules on `window` (`core.js` pattern also exports via `module.exports` for tests). Single page `index.html`, hash routes (`app.js`). |
| Styling | `tokens.css` (red/black/warm-white tokens, Fraunces + Inter self-hosted), `styles.css`, `surfaces.css`, `landing.css`, `learn.css`. |
| State / offline | `localStorage` key `gradepath-v2`, schema v3 (`core.js` `normalizeState`). Service worker `sw.js` precaches an explicit asset list; build stamps a content hash. |
| Auth / server | Optional Node 24 server `server.mjs` + `server/` (accounts, sessions, CSRF, AI tutor, Paystack). Vercel function `api/gateway.mjs`. |
| Database | SQLite (`node:sqlite`) locally, Neon Postgres via `pg` in hosted mode. Raw SQL migrations in `migrations/postgres/001–003`. **No ORM (no Drizzle).** |
| Deploy | Vercel static build: `npm run build` → `dist/` from an explicit allowlist in `scripts/build.mjs`. |
| Tests | `node --test`: 31 on main, 58 on Phase 1, 76 on Phase 2. `test/assets.test.mjs` keeps build/SW/server file lists in step. `npm run lint` (syntax check of every JS file) added on this branch and used in CI. |

## Phase 1: Exam core + design quick wins

| Item | Status | Where |
|---|---|---|
| Question bank schema (subject, topic, objective, difficulty, type, options, answer, explanation, model answer + marking points, review status, source label) | Done | `bank.js` (`normalizeQuestion`, `validateQuestion`, `sourceLabel`, `reviewLabel`), `test/bank.test.mjs`. Draft cloud tables in `migrations/drafts/question_bank.*.sql` (not applied). |
| Past-question library structure (browse by exam/year/subject/topic; practise by year, topic, mixed, timed) | Done (sample content) | `bank.js` (`browse`, `buildSet`), `library-ui.js`, `#library` page |
| Seed content, clearly labelled | Done | `bank-content.js`: 47 objective + 2 theory/practical, all GradePath originals. Year-grouped items are "GradePath sample paper · not an official exam". A notice on `#library` says so. |
| Topic-frequency engine | Done | `frequency.js`: `topicStats` (frequency, coverage, recency, hot), `heatStrip`, `repeatGroups` ("Asked N times since YEAR"), `crossExam`, `priorityList` (frequency × weakness), `weaknessFromAttempts`. `test/frequency.test.mjs`. |
| JAMB CBT simulator | Done | `cbt.js` engine + `cbt-ui.js` + `cbt.css`, `#cbt` page. 4 subjects, 2 h, grid, calculator (no `eval`), A–D/N/P/F/S keys, autosave on every change + every 5 s, resume prompt, gap-capped timer for power cuts, auto-submit, /400 with subject + weak-topic breakdown. `test/cbt.test.mjs`. |
| Richer questions | Partial | Passages, SVG diagrams and `$…$` maths render (`bank.richHtml`, a small offline renderer). Full KaTeX not vendored: decision pending. |
| Mobile: no blank space above hero | Done | `landing.css`: copy first, illustration after it and smaller, hidden under 400 px |
| Hero text visible immediately | Done | Title/lead animations removed; only the illustration animates |
| Sticky primary button on mobile | Done | `.lp-sticky-cta`, appears once the hero CTA scrolls away (`landing.js`) |
| Brighter red text on black | Done | `--red-300` in `tokens.css` |
| Shorter homepage + More tools grid | Done | Order: hero, paths, grades, practice/CBT, planner, More tools, CTA. Pricing not added (Phase 2, needs your copy sign-off). |
| Lighter hero image on mobile | Done | Canvas drawn at 1x on phones (¼ of the pixels) |
| Live mini GPA calculator in hero | Done | `#lp-mini-gpa`, `core.miniGpa`, `test/landing-mini-gpa.test.mjs` |
| JAMB question bank, 800 per subject in 25 subjects | Partial (`feat/jamb-question-bank`) | 7,045 written, 0 approved (the newest 4,227 on `feat/phase-35-hard-questions`). In School Box as drafts (`feat/school-box-question-bank`). `GradePath-Question-Bank/reports/tracker.md` |

## Site redesign (owner request, 17 Dec, `feat/site-redesign`)

| Item | Status | Where |
|---|---|---|
| Real page addresses | Done | `routes.js`; build writes one HTML file per page with its own title/description; sitemap lists all; old `#` links redirect |
| AI Testing Lab (replaces Coding Lab) | Done | `ai-lab.js`, `ai-lab-ui.js` |
| Formula library | Done: 44 formulas | `formulas-more.js`, general solver in `learn-core.js` |
| Final year project ideas | Done: 50 ideas | `project-ideas.js` |
| Study Pal mascot | Done | `pal-mascot.js` |
| Account page redesign, phone calendar fix | Done | `surfaces.css`, `landing.css` |

## Learning library (owner request, 17 Dec)

| Item | Status | Where |
|---|---|---|
| Nigerian History | Done as drafts (`feat/site-redesign`) | 31 stories incl. Peoples of Nigeria (Urhobo, Isoko, Ogoni, Ikwerre, Itsekiri, Ijaw, Efik/Ibibio, Tiv, Nupe, Igala, Jukun), maps, timelines and diagrams; with study notes and essay questions (`learn-content.js`, `history-study.js`, `history-extra.js`). All await historian review. |
| Hausa, Igbo, Yorùbá | Draft starter courses | `languages-content.js`; await native-speaker review before being marked open. |

## Phase 2: Money + retention

| Item | Status | Where |
|---|---|---|
| Weakness engine → next week's plan | Done (`feat/phase-2-money-retention`) | `frequency.revisionTasks` + `cbt-ui.js` `planRevision`: after each mock or practice set, weak topics (hot first) become Study Room tasks for next week on the least-busy days, without duplicates. Tests in `test/frequency.test.mjs`. |
| Paystack weekly/monthly, transfer/USSD, grace, pause/resume | Partial (`feat/phase-2-money-retention`) | Weekly ₦500 + monthly ₦1,000 plans (`createBillingPlans`), grace period (`server/entitlement.mjs`). Card/transfer/USSD are Paystack checkout channels. Pause/resume waits on the schema decision (Q8). TEST mode only. |
| Free vs paid gating | Done (`feat/phase-2-money-retention`) | `quota.js` + `GP.useQuota`: 1 mock/week, 3 practice sets/day for free; Plus unlimited. Client-side (offline-first). AI quotas stay server-side (`server/ai.mjs`). |
| Streaks + freeze, weekly goals, countdown on-track | Done (`feat/phase-2-money-retention`) | `retention.js` + Overview strip `#home-streak` (`app.js` `renderStreak`). One automatic freeze per Mon–Sun week. Activity = completed tasks, practice attempts, finished mocks. Tests: `test/retention.test.mjs`. |
| Sunday "week ahead" message | Done, not scheduled (`feat/phase-2-money-retention`) | `server/digest.mjs` + `scripts/send-week-ahead.mjs`; opt-in on Account page (`PUT /api/account/week-ahead`). Email via Resend; WhatsApp channel is a stub. Scheduling is an owner decision. |
| Shareable result cards | Done (`feat/phase-2-money-retention`) | CGPA PNG in `grades.js` (pre-existing; fixed a ReferenceError when a projection was shown). Mock/practice card: `cbt.shareCard` + `cbt-ui.js`, 1080×1920, Web Share or download, labelled "not an official exam result". |
| Pricing section, "For schools" page | Partial (`feat/phase-2-money-retention`) | `#schools` page done (`schools.js`, `schools-ui.js`); booking button disabled until the owner sets `SCHOOL_CONTACT`. Pricing section not started: waits on pricing-copy sign-off. |

## Phase 3: School Box (Electron)

| Item | Status |
|---|---|
| `/school-box` | Partial (`feat/phase-3-school-box`) | Done: shared Drizzle schema, migrations 0000–0002, exam service, LAN API, student exam page, staff roles + API, admin page (templates, live invigilation, pause/extend/reset/close, results, Excel/CSV student import with printable login cards, PIN reset), outage- and pause-aware clock. Desktop app (Electron control panel, QR, health, USB backups), Windows installer via CI, portable zip, setup guide, Excel/CSV question import. Cloud sync of results: built on `feat/saas-phase-3-school-box-sync` (see "School SaaS platform" below). Not yet: Word import, code signing, reports (item analysis, report cards, slips), WAEC theory marking, licence, down-sync of students/classes. |

## Phase 4: WAEC/NECO track + expansion

| Item | Status | Where |
|---|---|---|
| WAEC/NECO plans, mock marks | Partial | `exams.js` |
| Theory practice / marking guides | Partial | Schema supports theory + marking points (`bank.js`); no UI. |
| AI theory marking, photo solving, notes-to-quiz | Partial | `server/ai.mjs` tutor built but off in production. |
| Practicals guides, English tools, grade predictor, 5-credits tracker, timetable plan, combination checker | Not started | |
| Parent dashboard | Not started | |
| School SEO pages | Not started | Only `/` is indexable (hash routes). |
| Referrals, groups, low-data mode, PWA prompt | Not started | SW exists; no install prompt. |
| Light mode | Done | `appearance.js`, `tokens.css` |
| Accessibility | Partial | Reduced motion, labels; no screen-reader audit. |
| Analytics | Not started | |

## School SaaS platform (roadmap section 11)

Owner decisions and the full plan: `docs/SAAS_TRANSFORMATION_AUDIT.md`. Nothing below is switched on in production:
migrations 004–009 are on production since 21 Dec 2026 and the site connects as the restricted `gradepath_app` role; school
features stay off until the owner extends backups and sets `GRADEPATH_SCHOOLS=on` (`docs/PHASE_3_SCHOOL_BOX_SYNC.md`).

| Phase | Status | Where |
|---|---|---|
| 0. Audit | Done (merged) | `docs/SAAS_TRANSFORMATION_AUDIT.md` |
| 1. Tenancy foundation (schools, memberships, audit log, RLS) | Done (merged) | `migrations/postgres/004_tenancy.*`, `server/tenancy*.mjs`, `docs/TENANCY.md` |
| 2. School management core (terms, classes, subjects, enrolment, staff invites) | Done (merged), not deployed | `migrations/postgres/006_school_core.*`, `server/school-core.mjs`, records sections in `school-admin-ui.js`, box roster down-sync. `docs/PHASE_2_SCHOOL_CORE.md` |
| 3. School Box identity and result sync | Done (merged), not deployed | `migrations/postgres/005_school_devices.*`, `server/devices.mjs`, school/device routes in `server.mjs`, `school-admin-ui.js`, `school-box/src/cloud.js`, box window "GradePath cloud". Class-list down-sync added in Phase 2. `docs/PHASE_3_SCHOOL_BOX_SYNC.md` |
| 6. Parent and guardian portal (consented links, published report cards, notifications, access log) | Done (merged) | `migrations/postgres/008_guardians.*`, `server/guardians.mjs`, `parents-ui.js` (Parents page and For schools sections). `docs/PHASE_6_PARENT_PORTAL.md` |
| Neon production hardening (least-privilege role, role-aware RLS, Argon2id, TLS, timeouts, backups, performance) | Done on branch; verified on Neon `staging`; **migrations 004–009 applied to production 21 Dec 2026**; site uses `gradepath_app` since 21 Dec; **NO-GO for `GRADEPATH_SCHOOLS=on`** until backups are extended | `migrations/postgres/009_*`, `docs/NEON_PRODUCTION_SETUP.md`, `docs/PRODUCTION_DATABASE_SECURITY.md`, `docs/PRODUCTION_VERIFICATION_REPORT.md`, `docs/DATABASE_BACKUP_AND_RECOVERY.md`, `docs/DATABASE_PERFORMANCE.md` |
| 4. Academic management (assessments, grades, scores, School Box marks into CA, broadsheet, positions, locks, report cards) | Done (merged) | `migrations/postgres/007_academics.*`, `server/results-calc.mjs`, `server/academics.mjs`, `academics-ui.js`. `docs/PHASE_4_ACADEMICS.md` |
| 7. Academic intelligence | Done on `feat/phase-7-academic-intelligence`, not deployed: weak topics (School Box answers), at-risk students, class trend. Thresholds are defaults awaiting the owner | `server/intelligence*.mjs`, `insights-ui.js`, `test/intelligence.test.mjs` |
| 8. Platform super-admin | Done on `feat/phase-8-platform-admin` (stacked on Phase 7), not deployed: school list with counts, suspend and reactivate. No billing or revenue (prices undecided) | `server/platform.mjs`, `platform-ui.js`, `test/platform.test.mjs` |
| 46. WAEC practice | Done on `feat/phase-46-waec`, merged and live since 2 Jan 2027 (pull request 35, migration 031). No question is approved yet, so students would see none | `docs/WAEC.md`, `waec-*.js`, `server/waec*.mjs`, `migrations/postgres/031_waec.*`, `test/waec*.test.mjs` |
| School billing (monthly tiers; ₦1,000/week for students outside a school) | Not started | Pricing copy unchanged; monthly student plan still to confirm |
## Content rules check

- `catalog.js` questions are original and the UI already says they are not past papers. New bank keeps that: every question renders its source label.
- No scraped or imported past papers in the repo.
