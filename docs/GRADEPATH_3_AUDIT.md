# GradePath 3.0: what exists, what is missing, what is broken (26 Dec 2026)

The audit the "GradePath 3.0" brief asks for. Read from the code on `main` @ `0002ab1`, not from older notes. Earlier audits: `ERP_AUDIT_AND_PLAN.md`, `MASTER_PROMPT_AUDIT.md`.

**In short:** most of Phase 1 of the brief is built and tested. School accounts are switched off, so no real school has used any of it. Four faults that lose exam
answers were found in School Box and reproduced. The real gaps are approval limits, backups, item analysis, theory marking and the five new school modules.

## How it was checked

| Check | Result |
|---|---|
| Site tests, Windows tests, mobile unit tests | 470 of 470; 95 of 97 (2 skipped by default); 9 of 9. Run on the `feat/phase-34-students-first` and `feat/phase-32` copies, not on `main` itself |
| Lint, build, mobile type check, known faults in shipped packages | Clean, clean, clean, none |
| Neon settings, read only | See "Backups" below |
| Losing answers in School Box | Reproduced in a browser against a throwaway exam server, with a control case that works |

**Not checked:** the browser scripts in `scripts/e2e-*` and the mobile journeys (last run for their own releases), a real phone, a real Paystack test payment, a real sign-in on the live site, installed Windows apps.
"Tested" below means automated tests exist and pass. It doesn't mean a school has used it.

## Faults found

| # | Fault | Effect | Proof |
|---|---|---|---|
| F1 | `school-box/public/student.js` throws away a waiting answer when the exam computer refuses it for any reason, a pause included | Wi-Fi drops, the student answers, Wi-Fi returns while the exam is paused: the answer is gone | Reproduced |
| F2 | Submit doesn't wait for answers still waiting to be resent | Submit within 3 seconds of Wi-Fi returning: the last answers are gone | Reproduced |
| F3 | After the exam server restarts, every sign-in ends, and the waiting answer is thrown away with it | A restart can cost each student their unsent answers | Reproduced |
| F4 | Answers that arrive after time ran out are dropped, and nobody is told | The student sees a score with no sign that something is missing | Reproduced |
| F5 | The chosen backup folder is kept in memory only | After School Box restarts, the 10-minute USB backups stop until someone chooses the folder again | Reproduced |
| F6 | The exam database has no way to put a backup back. School management's records do | A backup exists but a school can't use it without help | Read in `desktop/main.mjs` |
| F7 | Renewal reminders go out only when someone presses a button. No daily job exists | Schools aren't warned before a plan ends | Read in `vercel.json`, `admin/admin.js` |
| F8 | `APPROVAL_CENTRE.md` says nobody is told about approvals. Notices were added in migration 028 | Wrong documentation | Read in `server/notices.mjs` |

F1 to F5 are fixed on `feat/phase-37-exam-safety` and F8 is corrected there. F6 is fixed on `feat/phase-38-exam-restore`, with one more found on the way: stopping the exam server from the window used up students' time. F7 is fixed on `feat/phase-39-outside-backups` and starts once the owner sets `CRON_SECRET`.

## Backups (Neon project `gradepath`, read 26 Dec 2026)

- Changes can be undone for **6 hours**. There are **no snapshots** and no schedule. No copy is kept outside Neon.
- There are 10 branches. `production` isn't protected from deletion. If the plan's limit is 10 branches, the next "copy before a change" will be refused, so old `pre-…` and `rehearse-…` branches may need deleting first.
- Restoring was rehearsed on 21 and 22 Dec. Pointing the site at a restored copy has never been rehearsed.
- **Verdict: school accounts must stay off** until the daily copy outside Neon is running and one has been put back (`DATABASE_BACKUP_AND_RECOVERY.md`). It is built on `feat/phase-39-outside-backups`.

## The matrix

Status words are the brief's own.

### Phase 1: repair and complete

| Item | Status | What exists | What is missing |
|---|---|---|---|
| 1. Approval Centre | Implemented and tested | One list for results, money, leave, payroll and journals. Nobody approves their own request (checked by the database). Authority is checked when deciding. Rejections need a reason. A request's amount can't be changed after it is sent. Notices, and a person's last 20 decisions | – |
| 1. Limits by amount, role, type and campus; levels | Built and tested on `feat/phase-45-approval-limits`, not merged or live | Money requests: `docs/APPROVAL_LIMITS.md` | By department, steps at the same time, payroll and journals |
| 1. Splitting detection, stand-ins with an end date, deadlines, escalation, speed and workload reports | Built and tested on `feat/phase-51-approval-timing`, not merged or live | Money requests: `docs/APPROVAL_TIMING.md` | Results, leave, payroll and journals; public holidays |
| 2. Snapshots, copies outside Neon, alerts | Not implemented | Written steps and two rehearsals | See above |
| 2. Tenant isolation, migration checks, health page | Implemented and tested | Forced row security, a restricted database role, `test/isolation.test.mjs`, `test/rls-security.test.mjs`, health in Super Admin | Health doesn't cover backups |
| 3. Students, staff, attendance, admissions, sessions, programmes, results, finance, accounting, payroll, leave, documents, both portals, notices, trends, search | Implemented and tested, hidden (school accounts off) | Each has a service, database rules, a page and tests | Students can't ask the school for anything |
| 3. Import and export | Partially implemented | Students and staff | Classes, scores, fees and parents can't be imported |
| 4. Autosave, resume, pause, extra time, clock fair after a power cut, no double submission, sync that repeats safely, updates | Implemented and tested | Every answer is written to disk before the reply | F1 to F4 |
| 4. USB backup and recovery | Partially implemented | Backups while an exam runs | F5, F6 |
| 4. Registering each computer, health of each computer | Not implemented | A browser gives itself an id; the invigilator can release it | See item 8 |

### Phase 2: intelligence

| Item | Status | What exists | What is missing |
|---|---|---|---|
| 5. Early warning | Partially implemented | Per class: low average, falling average, weak topics (`server/intelligence.mjs`) | Attendance, coursework and practice as evidence; severity; who acts, follow-up and outcome; overriding; department view |
| 6. Command Centre | Not implemented | Search, and an AI tutor for studying only (OpenAI, off) | All of it. Sending school records to an AI company needs the owner's decision |
| 7. Trends | Implemented and tested | Attendance, averages, fees and numbers by term; class trend; staff workload | Comparing subjects, classes and departments; student improvement; forecasts |

### Phase 3: CBT

| Item | Status | What exists | What is missing |
|---|---|---|---|
| 8. Computer registry | Partially implemented | Centres: labs, computers, serial number, faults and repairs. School Boxes: one-use link code, secret stored as a hash, revoking, last seen | Student computers: pairing, last heartbeat, version, current exam, moving between labs |
| 9. Exam analytics | Partially implemented | Scores by subject and topic, corrections, CSV | Difficulty, discrimination, wrong-option use, time per question, reliability. School Box keeps every answer, so all but time can be worked out now. The cloud keeps only totals |
| 10. Theory marking | Partially implemented | The question format holds model answers and marking points | Answering, rubrics, markers, moderation, re-marking |
| 11. Integrity and incidents | Partially implemented | Centres: incidents with severity and resolution. School Box: second device refused, leaving the screen counted, activity log | Incidents in School Box, a candidate's history, unusual patterns. A second device can continue a centre exam and nothing records it |

### Phase 4: new school modules

| Item | Status | Notes |
|---|---|---|
| 12. Digital student ID | Not implemented | No student photo either. Photos of children need the owner's decision |
| 13. Public document check | Not implemented | Issuing, numbering, versions, replacing and withdrawing are done and tested (migration 026). Only the public check, code and log are missing |
| 14. Library | Not implemented | |
| 15. Transport | Not implemented | |
| 16. Alumni | Not implemented | "Graduated" is a student status only |

### Phase 5: business

| Item | Status | What exists | What is missing |
|---|---|---|---|
| 17. Subscriptions | Implemented and tested, disabled | Plans, trials, monthly and annual, server-side checks with Paystack, grace, suspension, refunds, receipts, limits, modules by plan | Prices (owner), a real Paystack test run, F7 |
| 18. Onboarding | Partially implemented | Registering, review, invitations, import, each setup page | One guided path with progress |
| 19. Commercial figures | Partially implemented | Revenue, monthly value, failed payments, active schools, growth, who came back | Renewal rate, churn, trials that became paid, use by feature |

### Phases 6 and 7: phone, quality, security

| Item | Status | What exists | What is missing |
|---|---|---|---|
| 20. Mobile | Implemented but not sufficiently tested | Android and iPhone app, secure token, offline, uploads, reminders | **Never run on a phone.** Push notifications, email links that open the app |
| 21. Interface | Implemented and tested | Every screen was audited in phase 30 | Real Safari and Firefox, a screen reader used by a person |
| 22. Security | Implemented and tested | Argon2id, same-origin check on every change, strict cookies, rate limits, row security, append-only log | Super Admin uses a password alone until launch. No rule for deleting old records. Accepting an invite doesn't need a confirmed email |
| 23. Tests | Implemented and tested | 574 passing | A real Postgres run in GitHub (tests use PGlite) |

### Loose ends in Git
- `feat/phase-27-nigeria-discovered` already uses **migration 030**. The runner refuses gaps, so approval limits took 030 and that branch must renumber when it merges.
- Unmerged and waiting for the owner: phases 27 (Nigeria), 32 (privacy and terms), 34 (students first). `parked/result-pins` stays parked.

## The plan

One branch each, in this order. A phase starts when the one before it passes its tests. Nothing goes live or touches the production database without the owner's yes.

| Phase | Work | Database |
|---|---|---|
| 37 | Exam safety: F1 to F5 | None |
| 38 | Put an exam backup back (F6) | None |
| 39 | Backups: a daily copy outside Neon, a restore check, an alert when a copy fails, a daily job (F7) | None |
| 40 | Approval limits: rules by amount, type, role and campus; steps; splitting; safe treatment of waiting requests | New tables |
| 41 | Approval stand-ins, deadlines, escalation, reports (built as phase 51) | New tables (migration 032) |
| 42 | Early warning, then comparisons and forecasts | New tables |
| 43 | Exam analytics, then incidents in School Box | Small |
| 44 | Computer registry | New tables |
| 45 | Theory exams and marking | New tables |
| 46 | Public document check, then student ID | New tables |
| 47 | Guided onboarding, commercial figures | Small |
| 48 | Library, transport, alumni, one at a time | New tables |
| 49 | Command Centre, once its data sources above are settled | Small |

The Command Centre is later than the brief puts it, because it answers from approvals, warnings and analytics that don't exist yet.

## The owner decides

1. **Backups:** pay Neon for longer history and snapshots, or keep copies elsewhere, or both?
2. **AI and school records:** may figures, or names, be sent to an AI company? Which one?
3. **Late answers:** should a teacher be able to accept answers that reached School Box after time ran out?
4. **Student photos** for ID cards: who gives consent for a child?
5. **Prices** for schools, and Paystack test keys for one real test payment.
