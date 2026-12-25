# GradePath 2.0: audit and implementation plan

Audited 23 Dec 2026 on branch `feat/phase-1-erp-audit`, from the code, the migrations and the tests. Findings marked **proved** were
reproduced by calling the real services on a real Postgres engine (PGlite) with made-up people. The rest come from reading the code.
Nothing was changed in the product or in production during the audit.

## 1. Summary

- The base is worth keeping. School data is walled off by Postgres row-level security as well as by the app, and the checks between schools held.
- The cloud side already covers much of a school's day. What's missing is mostly **money going out, people management, higher-education
  structures, custom roles, campuses inside one institution, and a separate Super Admin app**.
- One access fault must be fixed before any school is let in: marking a staff member "left" or "suspended" doesn't remove their access.
- School accounts are switched off in production (`GRADEPATH_SCHOOLS` unset), so no school is exposed to any fault below.

## 2. What the product is today

| Part | Where | Data |
|---|---|---|
| Website: student tools, JAMB practice, and the school, parent, centre and admin pages | `index.html` + plain JS modules, `routes.js` (23 pages) | Browser storage; account sync |
| API | `server.mjs`, `server/*.mjs`; `api/gateway.mjs` on Vercel | Neon Postgres, 98 tables, migrations 1 to 13 |
| School Box | `school-box/`: a **Windows app that runs exams offline** on a school's network | SQLite on the school's PC, synced to the cloud |
| GradePath Student | `school-box/student/` | On the student's PC |

**The name matters.** This brief calls the whole school ERP "School Box". Today that name belongs to the offline exam app; the ERP features are
in the website's school pages. See decision 1.

## 3. Findings, most serious first

**Update, 23 Dec 2026:** findings 1, 2, 5, 8, 9, 10 and 12 are fixed and tested on `feat/phase-2-foundation` (not deployed). The tables below are as
audited, before that work. See `docs/ROLES_AND_CAMPUSES.md`.

| # | Finding | Evidence | Fix in |
|---|---|---|---|
| 1 | **High.** Staff marked "left" still open the school, list students and save scores. Admins marked "suspended" still manage it. Only "Remove" ends access. `inSchool` checks membership, not `employment_status`. | Proved | Phase 2, first |
| 2 | **High.** Every admin has full finance access; it can't be withheld. The brief forbids this. | Proved | Phase 2 |
| 3 | **High.** One person can record a payment and reverse it alone. No approval step or second person anywhere in finance. | Proved | Phase 3 |
| 4 | **High.** An admin can publish results, and reopen published ones, with no review. There is no submit, HOD or approve stage. | Proved | Phase 3 |
| 5 | **Medium.** An admin can overwrite the owner's staff record, including setting it to "suspended". Harmless today only because of finding 1. **Fix both together**, or an admin could lock the owner out. | Proved | Phase 2 |
| 6 | **Medium.** Super Admin uses the same page, sign-in and 14-day session as students. No second factor and no password check before sensitive actions. One `admin` role covers everything. | Read | Fixed in Phase 4 (branch) |
| 7 | **Medium.** Anyone signed in can create a school and it's active at once. CBT centres do have a review step. | Proved | Fixed in Phase 4 (branch) |
| 8 | **Medium.** Every organisation member, including a "viewer", sees fee totals. | Proved | Phase 2 |
| 9 | **Medium.** The platform flag turns off all row-level limits for a transaction, and eight server files use it. Each use needs its own review and a test. | Read | Phase 2 |
| 10 | **Low.** The database lets any member of a school read its whole audit log. No page or API does so, and schools have no way to view their own log. | Proved | Phase 2 |
| 11 | **Low.** School Box's updater depends on `semver`, which has a known slow-input weakness (moderate). The site's packages have none. | `npm audit` | Fixed in Phase 6 (branch) |
| 12 | **Low.** One School Box test (`staff page shell`) can fail when the PC is busy: it reads the PIN box before the browser has cleared it. | Reproduced once; 4 of 4 alone | Phase 2 |
| 13 | **Low.** The database lets anyone whose session names a school read its student list; only the server checks membership. No page or API gets past that check. Found in the 24 Dec rehearsal. | Proved in SQL | Fixed in Phase 6 (branch), migration 023 |

Checks that held: another school's owner was refused by the app and saw 0 rows by direct SQL; a removed teacher was refused; a teacher without the
finance duty was refused fees; a school owner was refused the platform view.

## 4. Feature status against the brief

Updated on 24 Dec 2026, after phase 3e. **Done** = built and covered by tests. **Partial** = some of it works. **Missing** = no table, API or page.

| Brief | Feature | Status | What exists, or the gap |
|---|---|---|---|
| 3.1 | Institution profile and branding | Done | 3e: badge, colour and logo online as well |
| 3.1 | Sessions, terms, classes, subjects, grading | Done | Primary and secondary |
| 3.1 | Faculties, departments, programmes, courses, semesters, credit units, CGPA | Done | 3a, with departments from Phase 2 |
| 3.2 | Multi-campus | Done | Phase 2: campuses inside a school, transfers and campus roles |
| 3.3 | Admission, records, promotion, graduation, withdrawal | Done | |
| 3.3 | Institutional documents | Partial | Application, assignment and resource files only |
| 3.4 | Teacher allocation, timetable, attendance, assessment, result calculation, report cards | Done | |
| 3.4 | Result verification and approval chain | Done | 3b |
| 3.5 | Fee items, class invoices, part payments, receipts, balances, bank matching | Done | |
| 3.5 | Discounts, scholarships, refunds, programme fees | Partial | 3c. No fees set by programme |
| 3.5 | Income, expenses, vendors, approvals | Done | 3c |
| 3.5 | Payroll and salary records | Done | 3d. No tax or pension calculation |
| 3.5 | Budgets and financial statements | Done | 3c |
| 3.6 | Staff records and attendance | Done | |
| 3.6 | Leave, workload, performance | Partial | 3d. No performance reviews |
| 3.7 | Announcements, in-app notices, calendar | Done | |
| 3.7 | Email and SMS | Partial | Email is written but has no key; SMS is a stub |
| 3.8 | School analytics | Partial | Counts, fees, attendance, class insights; no trends dashboard |
| 4 | Predefined roles | Done | 14 ready-made roles, plus student and parent |
| 4 | Custom roles and granular permissions | Done | Phase 2 |
| 5 | Switchable modules | Done | Phase 2; by plan or school in Phase 4 |
| 5 | Parent portal | Done | Optional since Phase 2 |
| 6 | Separate Super Admin application | Done | Phase 4 |
| 6.1 | Platform dashboard | Partial | Real revenue and lists |
| 6.2 | School directory, suspend, reactivate | Done | Search, filters and a page for each school, Phase 4 |
| 6.3 | School onboarding and approval | Done | Phase 4 |
| 6.4 | Plans, trials, invoices, limits | Partial | Prices and limits are edited without code, and the server enforces limits. Modules can be left out of a plan (Phase 4). Basic, Professional and Enterprise not set up |
| 6.5 | Support centre | Done | Phase 4 |
| 6.6 | Platform user management | Done | Phase 4 |
| 6.7 | Platform analytics | Partial | Revenue only |
| 6.8 | Audit logs | Partial | Recorded, and the app can't edit or delete them. Viewers for schools and Super Admin; previous values rarely kept |
| 6.9 | System health | Done | Phase 4 |
| 6.10 | Global announcements | Done | Phase 4 |
| 6.11 | Platform configuration | Partial | Phase 4: common settings; secrets stay in Vercel |
| 9 | JAMB format: 4 subjects, English compulsory, 60 + 40 + 40 + 40 | Done | The rules are enforced, but see the note below |
| 9 | JAMB question bank, 800 per subject | Partial | 2,818 of 20,000 written, **0 approved by a teacher, 0 published on the website** |
| 9 | Weak areas, bookmarks, applied reasoning, leaderboards | Done | Leaderboards need school accounts |
| 9 | School-managed JAMB preparation | Done (branch) | Enrolment, scheduled online mocks, class comparison, School Box mocks beside them. Online mocks are short of questions, see the note below |
| 10 | Navigation, widgets, terminology per school | Partial | 3a words, 3e menu and Today. Today's parts can't be rearranged |

**JAMB on the website is short of questions.** Its best four-subject mock (English, Mathematics, Chemistry, Physics) has 86 questions, not 180, and the
page says so. School Box has the drafts and does run all 180. The cure is teacher review, not code.

**AI:** no new AI is planned. The existing Study Pal and School Box assistant stay as they are, because the brief also says not to remove working features.

## 5. Baseline before any change

| Check | Result |
|---|---|
| Lint | 208 files, 0 failed |
| Build | 83 public files, 23 pages |
| Site tests | 276 of 276 pass |
| School Box tests | 86 of 87 in the full run; the other is finding 12 and passes alone. The desktop window test was not run |
| Not measured | Load, speed, phone layouts and accessibility of the school pages. They belong to Phase 6 |

## 6. Decisions

1. **Where the ERP lives.** Build it as its own online app shell, "School Box", on the existing API and database. The Windows app stays and becomes
   "School Box Exam Server", still working offline. Putting the ERP inside the Windows app would leave payroll and student records on one PC, out of
   reach of parents, other campuses and phones.
2. **Campuses.** Add campuses *inside* a school. The school stays the tenant, so the existing isolation rules keep working and a transfer between
   campuses never crosses tenants. Every school gets one default campus. Existing organisations stay, for groups of separately owned schools.
3. **Roles.** Add roles, permissions and assignments (each optionally limited to a campus or department) with one database function and one server
   function answering "may this person do this here?". Today's roles and duties are converted. Finance and salary permissions are never implied by "admin".
4. **Super Admin.** A separate app in this repository with its own address, sign-in cookie, short session and API routes, on the same database. The owner
   creates the extra Vercel project; **check its cost first**.
5. **Money records.** Entries are never edited or deleted, only reversed. The person who asks can't approve. This isn't a claim of statutory accounting compliance.

## 7. Plan

Each phase has its own branch. Migrations only add things, have a down file, and are tested on PGlite, then rehearsed on a Neon copy, then applied to
production **only when the owner says so**.

| Phase | Work | Migrations | Done when |
|---|---|---|---|
| 2. Foundation | Fix findings 1, 2, 5, 8, 9, 10, 12. Campuses, departments, roles and permissions, module switches, school audit viewer | 014 campuses, departments, staff lock-out; 015 roles, permissions, modules | Tests cover cross-school, cross-campus and each default role; left and suspended staff are refused |
| 3a. Academic structures | Institution types, faculties, programmes, courses, semesters, credit units, CGPA, custom terminology | 016 | One primary school, one university and one polytechnic can be set up in tests |
| 3b. Results approval | Submit, review, approve, publish, with stages set by the school | 017 | No one can approve their own submission |
| 3c. Finance | Discounts, scholarships, refunds, income, expenses, vendors, approvals, budgets, statements | 018 | Every action is audited; the asker can't approve |
| 3d. HR and payroll | Leave, workload, salary structures, payroll periods | 020 | Only people with the salary permission can read salaries, tested by direct SQL |
| 3e. School Box online app | New shell, dashboards, configurable navigation, branding | 021 (the plan said none; the badge and menu need storage) | Works from 360 px to desktop |
| 4. Super Admin | Separate app; onboarding, directory, support, users, health, announcements, configuration, entitlements | 019 (built before 3d at the owner's request) | A school role can't reach any Super Admin route |
| 5. JAMB | School enrolment, mock schedule, class comparison. Existing practice unchanged | 022 | Existing JAMB tests still pass |
| 6. Quality | Load, phone, accessibility, permission matrix, isolation, the updater dependency | 023 (the plan said none; finding 13 needs the database) | Results written down, failures included |
| 7. Release | Rehearse, back up, apply, deploy, verify | 020 to 023 (014 to 019 are live) | Checked on the live site |

## 8. What only the owner can supply

- Prices for Basic, Professional and Enterprise, and the Paystack test run.
- A teacher to approve questions. Without this the website's mocks stay short.
- An email key, an SMS provider if wanted, longer database backups, and the Super Admin project on Vercel. Some of these may cost money.
