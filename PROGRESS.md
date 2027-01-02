# GradePath progress (checkpoint log)

Read this first when resuming, then STATUS.md and PLAN.md, then `git status` and `git log --oneline -10`.

## Latest checkpoint: Windows apps 0.3.12 released, and its fixes live on the website (2 Jan 2027)
- **Branch:** `feat/phase-51-windows-0.3.12`, in `.claude/worktrees/gradepath-2-upgrade-54c94a`. Released with the owner's yes: tag `school-box-v0.3.12` is on `a3065ae`, the commit that was tested. Merged to `main` (`c99e9b8`, pull request 42) with the owner's yes, and live since 2 Jan 2027. No database change of its own.
- **Done:** both apps carry the website as it was at `main` @ `3022732`: course roadmap, problem solver, diagrams, illustrations, past-question analysis, saved items, JAMB Challenge Mode and the WAEC syllabuses. Where a tool needs the AI tutor or WAEC's questions, the apps say so.
- **Fixed, in the apps and on the website:** (1) study tool pages could stay on "Loading…" for good when their own file arrived before the tools they are built with (reproduced on the live site by delaying `app-tools.js`); (2) the loading shapes could cover a study note that opened quickly.
- **Linked School Boxes:** worked solutions, photos and AI diagrams go through the website's `/api/device/tutor`. The website has had its side since the merge.
- **Not in 0.3.12:** approval stand-ins and deadlines (migration 032), which reached `main` while 0.3.12 was being tested.
- **Checked on `a3065ae`:** lint, build; site 557 of 558 (the WAEC data test failed only on Windows line endings; already fixed on `main`); School Box 116 passed, 5 skipped by default and passed separately with real windows; work saved in 0.3.11 opens in 0.3.12; six pages opened 30 times each in the built app, none blank; browser checks study-tools, WAEC, search and pages. GitHub ran the School Box tests again before publishing.
- **Not checked:** running the installers, an installed copy updating itself, the real AI tutor, a real exam hall. The installers are unsigned, so Windows may warn.
- **Checked live after the merge:** with `app-tools.js` held back 2.5 s, the five study tool pages open (diagrams and roadmap stayed blank before), a study note stays open through six reloads, no page errors.
- **Exact next step:** the owner updates one PC from 0.3.11 to 0.3.12 and tries it. The next Windows version would bring approval stand-ins and deadlines.
- **Open questions:** none.

## Before that: stand-ins, deadlines, reminders and reports for approvals (2 Jan 2027)
- **Branch:** `feat/phase-51-approval-timing`, cut from `16bb197` (`main` plus one notes commit), in `.claude/worktrees/audit`. `main` @ `3022732` merged in. Pull request 40 opened 2 Jan 2027; the owner said to merge it once checks pass. Migration 032 is **in production** since 2 Jan 2027, after a rehearsal and the backup `pre-032-20270102` (`docs/RELEASE_032.md`).
- **Done:** money approvals only. Server, database rules, Approval Centre, phone app text, notices and daily job: `docs/APPROVAL_TIMING.md`.
- **Number:** was 031, now 032: WAEC's 031 went into production first (2 Jan 2027). This branch carries exact copies of WAEC's two 031 files, because the runner refuses gaps.
- **Fixed on the way:** a stand-in's list of 500 requests took 26 s; now about 0.5 s. A stand-in for the owner could have taken an earlier step and left nobody for the owner's; now they take only the owner's own step.
- **Checked (2 Jan 2027, with `main` merged in):** lint, build, all 572 site tests, phone app types and its 11 tests, ten browser checks (approvals, finance, accounting, notices, Super Admin, WAEC, pages), and 032 applied, undone and applied again on a Neon copy. School Box 115 of 118 (3 window tests skipped) before `main` was merged in.
- **Not checked:** the phone app on a phone; the app itself running against Neon at 032; the daily job on the live site (it needs `CRON_SECRET`, which isn't set).
- **Fixed in the checks:** the WAEC data test failed on Windows line endings; the Super Admin browser check picked a menu group instead of the "On" switch. **Not fixed:** `scripts/e2e-waec.mjs` passes every step but its program doesn't close by itself on Windows.
- **Exact next step:** after the merge, check the live site. The owner checks that Super Admin's Health page shows version 32 and sets `CRON_SECRET` on the website for automatic reminders.
- **Open questions:** none for this phase.

## Before that: public pages carry their own text (2 Jan 2027)
- **Branch:** `feat/phase-53-page-content`, cut from `main` @ `ae99f2c`, in `.claude/worktrees/seo`. Pushed for a pull request and merged with the owner's yes. No database change.
- **Why:** every public page sent nearly the same HTML: the whole app, with only the head and the open section different, and the content drawn later by scripts. That is a likely reason for poor indexing. Google's own reasons in Search Console haven't been read yet.
- **Done:** `scripts/page-content.mjs` writes each public page's text and links to related pages at the end of its own section, from the app's own records (stories, formulas, notes, courses, questions). Visitors see the same text. Private pages and School Box get none. A new public page needs an entry in `RELATED` there, and in `content` unless index.html already holds its text.
- **Combined with WAEC practice:** `main` @ `5a44ac4` was merged in, and `/waec-practice` lists its 64 syllabuses (not the unchecked study facts).
- **Checked:** lint, build, site 535 of 535; every page in Chromium signed out and signed in (`scripts/e2e-pages.mjs`, run alone: it can time out beside the test suite).
- **Not checked:** the School Box tests and build, the live site, what Google makes of it.
- **Exact next step:** once it is live, request indexing in Search Console for the main pages.
- **Open questions:** what does Page indexing in Search Console give as the reason for each page?

## Before that: WAEC practice (2 Jan 2027)
- **Branch:** `feat/phase-46-waec`, cut from `main` @ `bbec455`, in the main checkout. Pull request 35 is merged (`main` @ `9967a08`) and live since 2 Jan 2027. Migration 031 is **in production** since 2 Jan 2027, after a rehearsal and the backup `pre-031-20270102` (`docs/RELEASE_031.md`).
- **Done:** 64 WAEC syllabuses, study facts, 135 calculation templates, a question and paper maker, mocks, practice, hard questions, theory marking (words, or AI when a key is set), results and advice at `/waec-practice`; a reviewers' desk in Super Admin. Guide: `docs/WAEC.md`.
- **Checked:** lint, build, all 524 site tests (one old test used migration number 8 as its broken example; corrected and re-run alone), the student page and the reviewers' desk in Chromium with axe (computer light, phone dark), JAMB mock still starts. School Box 115 of 118 (3 window tests skipped, none failed); its start-up test timed out once at 15 s while other checks ran, and starts in 1.5 to 5 s alone.
- **Combined with phase 47 (2 Jan 2027):** `main` was merged into this branch. Lint, build, all 557 site tests and the browser checks for WAEC, challenge, pages, JAMB and search pass. Fixed on the way: after typing in search, the old page list stayed clickable until the results came, so a quick tap opened the wrong page.
- **Number clash:** `feat/phase-51-approval-timing` (not pushed) also has a migration 031. WAEC's 031 is in production, so that one must become 032 before it is rehearsed or merged.
- **Not checked:** the AI with a real key (tests use a stand-in), the app itself running against Neon at 031, whether each study fact is right (a teacher must), the Android app (it has no WAEC screen).
- **Exact next step:** the owner signs in to Super Admin, checks that Health shows version 31, and reviews WAEC questions. Renumber the 031 in `feat/phase-51-approval-timing` to 032.
- **Open questions:** may students see questions no teacher has checked (`GRADEPATH_WAEC_DRAFTS`)? Permission from WAEC for real past questions? Who checks each subject?

## Before that: slide to pay and Updates in the Android app (2 Jan 2027)
- **Branch:** `feat/phase-52-app-pay-updates`, cut from `main` @ `bbec455`, in `.claude/worktrees/payment-slider-update-side-93ab11`, with `main` @ `27b3e18` merged in. Pushed for a pull request 2 Jan 2027; not merged or released. No database change.
- **Done:** app 1.1.0. GradePath Plus with a slide to pay, only in the website's APK; an Updates page with what's new and the APK download. How both work: `docs/MOBILE_APP.md`.
- **Checked:** lint, build, site 534 of 534 (with `main` merged in); app types, unit tests 11 of 11, phone-sized browser journeys 15 of 15 with a pretend Paystack, every student screen at 320 px dark and 360 px light.
- **Not checked:** a real phone, Paystack's own test mode, downloading and installing the APK over 1.0.0.
- **Exact next step:** the owner reviews and merges the pull request; then, with the owner's yes, tag `android-v1.1.0`, then set `GRADEPATH_MOBILE_LATEST=1.1.0` on the website.
- **Open questions:** Paystack test keys and plan codes for the server. Without them the app doesn't show Plus.
- **Found, not fixed:** after a successful payment the website says "Payment is still pending", because `/api/billing/verify`'s `status` is overwritten by the subscription's (`server/billing.mjs`, `verify`). Plus does turn on. The app doesn't use that field.

## Before that: academic intelligence (2 Jan 2027)
- **Branch:** `feat/phase-47-academic-intelligence`, in `.claude/worktrees/gradepath-2-upgrade-54c94a`. Merged to `main` (`27b3e18`, pull request 36) and live since 2 Jan 2027. **No database change**: saved items travel in the existing workspace backup.
- **Done:** JAMB levels, Challenge Mode, adaptive advice and question reports; notes for four computing courses (19 topics); course roadmap from the NUC and University of Ibadan documents with progress and next courses; problem solver (by rule, and by the AI tutor for photos and word problems); diagrams; 14 illustrations; past-question analysis of papers the student adds; saved items; one search with filters, history and spelling help. Inventory and order of work: the phase 47 plan commit `df1f094`.
- **Rules kept:** a university is added only from its own published list; "suggested after" is GradePath's advice and says so; a lecturer counts only with evidence and at least two papers; course notes say they are drafts.
- **Browser check for this phase:** `node scripts/e2e-study-tools.mjs [folder]` and `node scripts/e2e-challenge.mjs`.
- **Checked (2 Jan 2027):** lint, build, site 534 of 534, School Box 115 of 118 (3 window tests skipped), and eight browser checks: study-tools, search, modes, challenge, study, jamb, pages, university.
- **Not checked:** the real AI tutor (no key here; photos, solving and AI diagrams were tested with a stand-in), a real phone, the Windows apps and the mobile build with these pages.
- **Exact next step:** the owner reviews the branch; then push it and open a pull request.
- **Open questions:** who will check the course notes? Which universities and faculties come next? When is the AI key set?

## Before that: approval limits (27 Dec 2026)
- **Branch:** `feat/phase-45-approval-limits`, cut from `main` @ `c11ffc0`, in `.claude/worktrees/audit`. Pull request 34 **merged and live 27 Dec 2026** (`bbec455`). Migration 030 is **in production** since 27 Dec 2026, after a rehearsal and the backup `pre-030-20261227` (`docs/RELEASE_030.md`).
- **Done:** which role approves how much, by kind and campus, with up to four steps; requests split into pieces count together. Server, School Box online pages, phone app and notices: `docs/APPROVAL_LIMITS.md`.
- **Number:** 030, not 031 as older notes say: the runner refuses gaps. `feat/phase-27-nigeria-discovered` must renumber its 030 when it merges.
- **Fixed on the way:** the list took 4.5 s with 500 limited requests waiting; now 0.1 s.
- **Checked:** lint, build, site 501 of 501, School Box 115 of 118 (3 window tests skipped, none failed), both approval pages in Chromium.
- **Not checked:** the phone app's changes (its packages aren't installed here; the type check finds nothing in the changed files), the app running against Neon at 030.
- **Exact next step:** the owner opens Super Admin and checks Health shows version 30 (it is behind a Vercel sign-in).
- **Open questions:** none for this phase.

## Before that: mobile offline test fixed (27 Dec 2026)
- **Branch:** `feat/phase-44-mobile-offline-test`, cut from `feat/phase-43-domain-seo` @ `bdef0b6` (`main` plus its release note). Not pushed, not merged. Test change only; no app or database change.
- **Cause:** the Timetable opens on today, but the pretend school has Biology only on Tuesday and Friday, so the "offline" browser test failed on Sunday, Monday, Wednesday and Thursday. It now chooses Tuesday itself.
- **Checked:** the old test with the phone set to each day of the week passes on Tuesday, Friday and Saturday only; the fixed one passes on all seven. Mobile browser tests 13 of 13, mobile unit tests and type check, lint, build, site 487 of 487.
- **Exact next step:** the owner decides on pushing and merging. The sitemap still needs submitting in Google Search Console.
- **Open questions:** as below.

## Before that: new domain and technical SEO (27 Dec 2026)
- **Branch:** `feat/phase-43-domain-seo`, cut from `main` @ `d367762`. Merged to `main` with the owner's yes (`c11ffc0`, fast-forward, no pull request) and live on 27 Dec 2026. No database change.
- **Done:** the public address is `SITE_URL` in `server/site.mjs` (https://www.gradepath.name.ng). `scripts/pages.mjs` writes each page's head, structured data, robots.txt and sitemap.xml for both the build and the local server; titles and descriptions are in `routes.js`, where `noindex: true` keeps a page out of search and the sitemap. An inner page's HTML now opens on that page instead of the home page. Link preview picture: `node scripts/brand.mjs --share`.
- **Kept on the old address:** where the Windows and mobile apps reach the service (`school-box/src/cloud.js`, `mobile/scripts/build.mjs`, two workflows). Don't redirect `/api` on the old address while installed apps use it.
- **Checked:** lint, build, site 487 of 487, 18 related School Box tests, 24 pages in Chromium with and without JavaScript. **Not checked:** the mobile build (its packages aren't installed here), the rest of the School Box tests, the installers.
- **When Study Pal opens:** remove `noindex` from its line in `routes.js`.
- **Known, not from this change:** the mobile browser test "offline" fails on `main` @ `d367762` too (`mobile/scripts/e2e.mjs:96`, waiting for "Biology"); the other 12 pass.
- **Exact next step:** find out why the mobile "offline" test fails. The owner submits the sitemap in Google Search Console.
- **Open questions:** when to send visitors from the old address to the new one. Work saved without an account stays in the browser under the old address.

## Before that: Windows apps 0.3.11 released (27 Dec 2026)
- **Branch:** `feat/phase-42-windows-0.3.11`, in `.claude/worktrees/audit`: `main` (`068144d`) plus the Overview wording (`6d86922`) and test changes. Released with the owner's yes: merged to `main` and tagged `school-box-v0.3.11`, both at `55d14ca`. Both published installers match their checksums. No database change.
- **Done:** both installers built from this branch: `school-box/dist/GradePath School Box Setup 0.3.11.exe` and `school-box/dist-student/GradePath-Student-Setup-0.3.11.exe` (not in git). Asked for by the owner: the Overview now says how many questions no teacher has reviewed, instead of "ready to use". The 0.3.11 build in `.claude/worktrees/android` doesn't have this; use the one here.
- **Fixed:** the real-window tests shared fixed ports, so anything else on port 3917 made them time out waiting for "running". Each run now has its own. That reproduces the unexplained 0.3.10 timeout exactly, but what held the port that time wasn't seen.
- **Checked:** lint, build, site 481 of 481; School Box 115 of 118, and the 3 skipped by default passed with real windows (two of them on the packaged app). In the packaged app an exam half written in 0.3.10 went on, kept its answer and was submitted, 5 of 5, and 3 of 3 after the wording change. The packaged student app opens.
- **Known, also in 0.3.10:** the School Box window counts papers every 3 seconds, so for up to 3 seconds Stop can ask about a paper just submitted, or not ask about one just started. Answers are saved either way.
- **Not checked:** running the installers, updating an installed copy, a real exam hall.
- **Exact next step:** the backup setup (owner), then approval limits (migration 031 onwards) with the owner's go-ahead.
- **Open questions:** which teachers will review the bank questions? Schools have all 7,197 now, marked not reviewed.

## Before that: School Box 0.3.11, with the new design and the 7,045 bank questions (27 Dec 2026)
- **Branch:** `feat/phase-42-question-bank-0.3.11`, in `.claude/worktrees/android`: `feat/phase-35-hard-questions`, `feat/phase-41-windows-0.3.10` (`2f36f71`) and `main` (`cad50a5`: the School Box redesign and 0.3.10) together. Merged to `main` on 27 Dec 2026 with the owner's yes; **not released** (no tag). No database change.
- **Why:** the owner saw 2,970 questions in School Box 0.3.9. The eight question rounds since 25 Dec were only on `feat/phase-35-hard-questions`.
- **Done:** School Box writes only new or changed questions when it starts (0.3 s for 7,199, from 4 to 5 s). Installer: `school-box/dist/GradePath School Box Setup 0.3.11.exe` (not in git). The first 0.3.11 build, with the old design, is in `school-box/dist/older/`.
- **Checked:** lint and build clean; site 481 of 481; School Box 114 of 118 with the browser tests on, 3 window tests skipped in that run and passed separately (School management on the built app, the other two on the app from source). In the built app: a box made by 0.3.10 went from 2,970 to 7,197 questions, all marked not reviewed; the Question bank page shows the new design with no page errors.
- **Known:** `startup.test.js` missed its 15-second limit in both full runs, once while running alone, then passed 3 of 3 (2.5 s, later about 6 s). Timing points to Windows being slow the first time it reads the packages (`express` took 6.4 s in a folder not read lately, 0.7 s after); not proven for that run.
- **Not checked:** running the installer itself, or updating over an installed School Box. Browser tests used Playwright from `.claude/worktrees/upgrade` through `NODE_PATH`.
- **Before the merge, on the joined version:** lint, build, site 481 of 481, School Box 115 of 118 with 3 window tests skipped and none failing.
- **Exact next step:** the owner tries the installer; then, with their yes, push the tag `school-box-v0.3.11`, which publishes both Windows apps. Then round 9 of the bank.

## Before that: hard questions towards the 20,000 (26 Dec 2026)
- **Branch:** `feat/phase-35-hard-questions`, cut from `cabfb8a` (`feat/phase-33-android-download`), in `.claude/worktrees/android`. Merged to `main` with phase 42; every question is still a draft, so none is on the website. No database change.
- **Goal (owner):** complete the bank, 800 in each of 25 subjects = 20,000, with more hard questions.
- **Done, round 8:** 575 new questions, all hard: Islamic Studies 84, Economics 70, Geography 67, Physical and Health Education 65, Music 62, Biology 59, Commerce 58, Principles of Accounts 56, Chemistry 54. The bank now has 7,045 written (4,688 hard), 0 approved, 12,955 to write.
- **Done, round 7:** 549 new questions, all hard: Mathematics 70, History 69, Agricultural Science 64, Biology 60, Chemistry 59, Home Economics 59, Principles of Accounts 58, Art 56, Literature in English 54.
- **Done, round 6:** 577 new questions, all hard: Computer Studies 76, Physics 74, Physical and Health Education 66, Islamic Studies 64, Music 63, Economics 60, Art 58, Geography 58, Commerce 58.
- **Done, round 4:** 552 new questions, all hard: History 66, Computer Studies 65, Islamic Studies 64, Commerce 61, Economics 61, Geography 60, Principles of Accounts 59, Art 59, Home Economics 57.
- **Done, round 5:** 531 new questions, all hard: Agricultural Science 71, Physical and Health Education 61, Biology 60, Music 59, Chemistry 57, Commerce 56, Principles of Accounts 56, Home Economics 56, Geography 55.
- **Done, round 3:** 524 new questions, all hard: Computer Studies 64, History 60, Agricultural Science 59, Music 59, Art 58, Economics 57, Physical and Health Education 57, Islamic Studies 56, Home Economics 54.
- **Done, round 2:** 464 new questions, all hard: Physical and Health Education 58, Music 56, Geography 53, Principles of Accounts 52, History 52, Islamic Studies 51, Art 51, Commerce 50, Home Economics 41.
- **Done, round 1:** 455 new questions (453 hard, 2 medium): Mathematics 71, Use of English 59, Computer Studies 56, Agricultural Science 53, Physics 52, Chemistry 38, Biology 38, Literature 33, Economics 32, Government 23.
- **Checked:** every batch passed the automatic checks (one right answer, calculations worked out again, no repeats). Every question was read again with the answers hidden; that changed one answer choice in round 1 and the wording of two questions in round 2, four in round 3, five in round 4, none in round 5, seven in round 6, four in round 7 and one in round 8 (no wrong answers found since round 1). The same assistant wrote and re-read them, so this does not replace a teacher.
- **Exact next step:** round 9, starting with the subjects furthest behind: History 314, Physics 315, Agricultural Science 317, Computer Studies 319, Mathematics 321, Home Economics 329, Literature in English 330, Art 335, Principles of Accounts 357; then more in every subject. Write a sheet, `node scripts/qbank/compile.mjs <subject> <sheet.txt> --dry`, save it, `npm run qbank`, commit.
- **Open questions:** who are the named teachers that approve questions? Nothing reaches the website until they do. French, Arabic, Hausa, Igbo and Yoruba need a fluent reviewer, and the set-book topics need the books.

## Before that: Windows apps 0.3.10 released (27 Dec 2026)
- **Branch:** `feat/phase-41-windows-0.3.10`, cut from `main` @ `d61d88b`, in `.claude/worktrees/audit`. Released with the owner's yes: tag `school-box-v0.3.10` is on `2f36f71`, the commit the owner's test installer was built from. Then merged into `main`. No database change.
- **Done:** version 0.3.10, carrying phases 37 and 38 and the current website. Testing the packaged app found two faults that 0.3.9 has too, both fixed: Stop and closing the app could hang for up to a minute while a browser held a spare connection; on a shared computer, a student choosing an answer dropped another student's waiting answer to the same question.
- **Checked:** lint, build, site 479 of 479; School Box 113 of 116, and the 3 skipped by default passed with real windows. The packaged School Box ran the exam server window test six times and the School management one once, opened data made by 0.3.9, and passed its database self-check; the packaged student app opens.
- **Not checked:** running the installers, updating an installed 0.3.9, a real exam hall. The installers aren't signed.
- **Not in 0.3.10:** the School Box redesign (phase 35), which reached `main` after that installer was built. It needs 0.3.11; `package.json` on `main` still says 0.3.10.
- **After the merge:** lint, build, site 481 of 481, School Box 114 of 117 and the 3 with real windows. The exam server window test timed out once in seven runs waiting for "running"; not explained.
- **Watch out:** a local installer build leaves `school-box/shared/`, and School Box tests use it when it is there. Run `npm run copy-shared` after pulling, or they test old files.
- **Exact next step:** the backup setup below (owner). Then 0.3.11 with the redesign, then approval limits (migration 031 onwards).
- **Open questions:** as below.

## Before that: School Box apps redesigned, with springs on Motion (26 Dec 2026)
- **Branch:** `feat/phase-35-school-box-elevate`, cut from `feat/phase-34-students-first`. `main` @ `d61d88b` merged in for its pull request. Merged to `main` (`4ce21a6`, pull request 32) with the owner's yes on 27 Dec 2026 and live on the website; in the Windows apps from 0.3.11. No database change, no server change.
- **Done:** the staff page, exam page, control panel, starting and no-connection windows, Study room notice, GradePath Student's bar and start tiles, and School Box online. Navy menus with a light that travels, an overview led by who is writing, a seat map in the live room, a two-column exam page on computers. Rules: `DESIGN.md`, `docs/MOTION.md`.
- **Library:** Framer Motion needs React, which GradePath doesn't use, so this is Motion, its plain JavaScript edition, already in the project.
- **Checked:** lint, build, 474 site tests, 96 Windows app tests plus the 2 that open the real desktop app, the School Box online script, the motion script, contrast (80 pairs), pictures in both themes at 1366 and 390 px, and no sideways scroll at 360 and 768 px.
- **Known:** with the site and Windows tests running together on this PC, three staff-record tests and the server start test failed once; each passed when run alone.
- **Not checked:** axe (not installed here), a real phone, an installed copy of the Windows apps, a screen reader used by a person.
- **Merge note:** `finished()` in `school-box/public/student.js` keeps both the late-answer handling from phase 37 and the new submitted mark.
- **After release:** all 7 GitHub checks passed; 4 live pages at 1280 and 390 px had no errors.
- **Exact next step:** try the exam page on a real phone before 0.3.11 is released.
- **Open:** the lesson video in "Answer faster" still shows the old exam page (`school-box/scripts/tutorial/make.mjs` makes it). GradePath Super Admin was left as it is: its different look is on purpose.

## Before that: a daily copy outside Neon (26 Dec 2026)
- **Branch:** `feat/phase-39-outside-backups`, cut from `feat/phase-38-exam-restore`, with `main` @ `b5fab13` merged in, in `.claude/worktrees/audit`. Merged to `main` (`0e083eb`) on 26 Dec 2026 and live. No migration, and nothing was changed in Neon.
- **Owner's decision:** keep copies outside Neon; no paid Neon plan.
- **Done:** `npm run backup` (key, save, check, restore); a workflow and a read-only account in `ops/backup/`; `/api/jobs/daily` for plan reminders.
- **Checked:** lint and build clean; site 479 of 479; School Box 111 of 114, 3 skipped by default. Every row compared after a restore; also run over a real connection with 60,000 accounts.
- **Pull request:** https://github.com/codeWithGojo/GRADE-PATH/pull/31. Its portable Windows build failed because `school-box-portable.yml` never installed the web app's packages; already so on `main`, unnoticed because it runs only on pull requests that touch School Box. Fixed on the branch.
- **Merge mistake, repaired:** `0e083eb` used the branch's own files and dropped the Dev Boyz links that had reached `main` a minute earlier. `fix/restore-dev-boyz` puts them back. Merge with `git merge`, never by reusing a branch's tree.
- **Not checked:** a run on GitHub, against Neon, or Vercel's daily call.
- **Exact next step:** the owner's setup in `docs/DATABASE_BACKUP_AND_RECOVERY.md`, once phases 36 to 39 are on `main`. Then phase 40, approval limits (new tables, migration 031 onwards).
- **Open questions:** late answers, school data and AI companies, student photos, school prices and Paystack test keys.

## Before that: putting an exam backup back (26 Dec 2026)
- **Branch:** `feat/phase-38-exam-restore`, cut from `feat/phase-37-exam-safety`, in `.claude/worktrees/audit`. Not pushed, not merged, not released. No database change.
- **Done:** "Put exams back" under Backups in the School Box window; an offer to use a backup when the exams can't be read at start; exam time now stops while the exam server is stopped.
- **Checked:** lint and build clean; site 472 of 472; School Box 111 of 114, and the 3 skipped by default passed when run with real windows (`SCHOOL_BOX_E2E=1`). Bad files, a full restore onto an empty second database and a failure in the last step are in `school-box/test/exam-restore.test.js`.
- **Not checked:** a real spare computer, a real USB drive, the installed Windows app.
- **Exact next step:** the owner asked to stop here. Next in the audit's plan is phase 39: a daily copy outside Neon, a restore check, a failure alert and a daily job for renewal reminders. It needs the owner's backup decision first.
- **Open questions:** as below.

## Before that: GradePath 3.0 audit, and exam answers kept safe (26 Dec 2026)
- **Branch:** `feat/phase-37-exam-safety`, cut from `feat/phase-36-audit` (audit only), cut from `main` @ `0002ab1`, in `.claude/worktrees/audit`. Not pushed, not merged, not released. No database change.
- **Done:** `docs/GRADEPATH_3_AUDIT.md`: what the "GradePath 3.0" brief asks for against the code, and the order of work. School Box no longer loses answers to a pause, a hurried Submit or a restarted exam server; answers that arrive after time runs out are recorded, and the student and teacher are told; the backup folder is remembered after a restart. `npm run lint` checks several files at a time.
- **Checked:** lint and build clean; site 472 of 472; School Box 103 of 105, 2 skipped by default. `startup.test.js` missed its 15-second limit once with every suite running together; it passed alone and in a full School Box run by itself. Each fault was reproduced in a browser first and has a test in `school-box/test/answer-safety.test.js`.
- **Not checked:** a real hall, a real phone, an installed Windows app. The browser part of that test is skipped where Playwright isn't installed, GitHub included.
- **Exact next step:** phase 38, putting an exam backup back from the School Box window. The fixes reach schools only with a new Windows version (0.3.10), when the owner asks for it.
- **Open questions:** the five under "The owner decides" in the audit. Migration 030 is taken by `feat/phase-27-nigeria-discovered`, so new ones start at 031.

## Checkpoint: final year projects lead to Dev Boyz (26 Dec 2026)
- **Branch:** `feat/phase-40-dev-boyz-projects`, cut from `main` @ `b5fab13`, in `.claude/worktrees/devboyz`. Merged to `main` (`82bba00`) on 26 Dec 2026. No database change.
- **Done:** every idea on Final Year Projects has "Get help with this", and a card under the tracker leads to Dev Boyz for the student's own project or more topics. The title fills in the form at `dev-boyz.vercel.app/projects.html?topic=`; nothing is sent until the student sends it on WhatsApp.
- **Checked:** lint, 472 tests, build, the study browser checks, 1280, 390 (dark) and 320 px, and the live Dev Boyz form opening with the topic filled in.
- **Exact next step:** the owner's yes to merge to `main`.
- **Remember:** if the Dev Boyz site changes address or its form's `topic` setting, change `HELP` in `projects.js` and the two links in `index.html`. The Windows apps carry this from their next version.

## Before that: the home page leads with students (26 Dec 2026)
- **Branch:** `feat/phase-34-students-first`, cut from `feat/phase-31-study-split`. Merged to `main` with the owner's yes on 26 Dec 2026, which puts it on the website. No database change.
- **Done:** students first in the headline, pictures, menu, questions and search text; the CBT, results, fees and parents sections for schools are now one section marked "Not open yet". What to change when schools can sign up: `docs/LANDING_SECTIONS.md`.
- **Checked:** on the merge with the Android download page: lint, build, 472 site and 95 Windows tests (2 skipped by default), smoke (24 pages), all eight visitors; before it, pictures at 1440 and 390 px.
- **Not checked:** real Safari and Firefox, a real phone. The Windows apps carry the old page until their next version.
- **After release:** live (`main` = `6af8a87`), GitHub's checks passed; 5 live pages at 1280 and 390 px had no errors. The browser tab still showed the old school title, set in `app.js`; fixed and live the same day (`main` = `b5fab13`).
- **Exact next step:** none for the website. The Windows apps carry the new page from their next version.
- **Also done:** the For schools page now says School Box isn't open for download yet. The exam server start test timed out once in the full run on a busy PC, then passed three times alone.
- **Open:** the "Open School Box online" button on that page leads to a "not open yet" page; the owner chose to keep it.

## Launch readiness check (26 Dec 2026)
- **Branch:** `feat/phase-31-study-split`. Notes only; no code, database or setting changed.
- **Checked:** lint (316 files), build, 470 site tests, 95 Windows tests (2 skipped by default), no known faults in shipped packages, GitHub checks on `main`; live pages, and the live site opening offline in Edge.
- **Verdict:** not ready to announce. A free student launch waits for: the privacy and terms pages (`feat/phase-32-legal-pages`, 4 details blank), an email key (password reset is off), longer backups (6 hours, no snapshots), and one real sign-in test. Schools and payments wait for more.
- **Live state:** migration 29, 2 users, 0 schools, 0 payments; email, AI, payments and school accounts off; School Box download closed.
- **Owner's decisions (26 Dec 2026):** the home page leads with students until schools can sign up; the privacy and terms pages wait.

## Before that: the Android app on the download page (26 Dec 2026)
- **Branch:** `feat/phase-33-android-download`, cut from `main` @ `8ac6874`, in `.claude/worktrees/android`. Merged (`main` = `0002ab1`) on 26 Dec 2026. No database change.
- **Done:** `/download` offers the Android app with install steps, and says it isn't out yet until a version is published; the home page points phones there. A release workflow (`gradepath-android-release.yml`, tag `android-v1.0.0`) that signs, checks and publishes the APK; `npm run android:key` makes the owner's signing key. The website copy of the app updates from `/download` instead of Google Play. Steps: `docs/DOWNLOADS.md`.
- **Checked:** the full site tests, lint, build, smoke, eight visitors (one downloads the APK from a pretend release); in `mobile/`, types, unit tests and the update and offline journeys; the key script with a throwaway key.
- **Not checked:** the release workflow has never run, so there is no signed APK yet, and the app has never run on a real phone.
- **Exact next step:** the owner makes the key and adds the two GitHub secrets; then push `android-v1.0.0`, and try the downloaded app on a real phone.
- **Open questions:** is `com.gradepath.app` the right app id? It can't change once people have the app.

## Before that: Study Room split, formulas by topic, Study Pal coming soon (26 Dec 2026)
- **Branch:** `feat/phase-31-study-split`, with `main` @ `da15935` merged in. Merged (`main` = `8ac6874`) and live on the website since 26 Dec 2026. No database change.
- **Done:** the owner's three choices from `docs/UI_AUDIT.md`. The notices test no longer fails when a random id holds "123".
- **Next step:** none for the website; the Windows apps carry it from the next version (0.4.0 or 0.3.10).
- **Open:** a GradePath "Are you sure?" box in place of the browser's own.

## Before that: GradePath Mobile for Android and iPhone (26 Dec 2026)
- **Branch:** `feat/phase-28-mobile`, cut from `main` @ `397f76a`, worked on in `.claude/worktrees/mobile`. Pushed 26 Dec, not merged, not live. No database change.
- **Done:** the app in `mobile/` (Capacitor, TypeScript) for students, teachers, the school office, parents and invigilators; token sign-in, sign out everywhere and app versions on the server; Android and iPhone projects, icons, signing setup and a GitHub build workflow. Everything, with its limits: `docs/MOBILE_APP.md`.
- **Checked:** 466 site tests, lint, build; in `mobile/`, type check, 9 unit tests, 13 journeys, and every screen at 320 and 360 px, light and dark.
- **Not checked:** GitHub builds the debug APK and the iPhone simulator app; no signed AAB or iPhone build for real phones yet. Camera, fingerprint lock, secure storage, reminders and downloads have never run on a phone.
- **Exact next step:** the owner tries the APK (GitHub Actions, GradePath Mobile, Artifacts) on a real phone; fix what that finds. The live server needs this branch before the app can sign in there.
- **Open questions:** is `com.gradepath.app` the right app id (it can't change after the first upload)? A public privacy page is needed for both stores. Should push notifications be built (database change, plus Firebase and Apple keys)?

## Earlier checkpoint: every screen audited and simplified (26 Dec 2026)
- **Branch:** `feat/phase-30-simplify`, cut from `feat/phase-29-motion` (so it carries the animations too). Merged (`main` = `5b9ed24`) and live since 26 Dec 2026; tag `school-box-v0.3.9` published the same day. No database change.
- **Done:** `docs/UI_AUDIT.md` (page by page, priorities, what changed, what needs a decision); before and after pictures in `docs/ui-audit/`.
- **After release:** GitHub's checks passed; 56 live page views at 1280 and 390 px had no errors; the download page gives 0.3.9 and both update files name it. The installers were not opened.
- **Checked:** 464 site and 95 Windows tests (2 skipped by default), lint, build, smoke, contrast, every browser script, the new `scripts/e2e-study.mjs` (with axe in light, dark, phone and computer), all screens at 1440, 1280, 1024, 768 and 390 px.
- **Not checked:** real Safari and Firefox, a real low-cost phone, a screen reader used by a person.

## Before that: animations throughout (25 Dec 2026)
- **Branch:** `feat/phase-29-motion`, cut from `feat/phase-26-school-site`. Not merged, not live. No database change.
- **Done:** page changes, card entrances, menus, dialogs, messages, hover and press, on Motion (the plain JavaScript edition of Framer Motion), in the study site, School management, Super Admin, the demo and the exam hall (`docs/MOTION.md`). Fixed on the way: closing the phone menu and opening it again at once could leave it empty.
- **Next step:** the owner's yes to merge to `main`; the Windows apps need a new version (0.3.9) to carry it.
- **Two branches to tell apart:** `feat/phase-27-motion` holds only a Nigeria Discovered commit (`92729f3`) made there by accident; that work lives on `feat/phase-27-nigeria-discovered`. Merge the animations from `feat/phase-29-motion`, which has no migration 030.
- **Checked:** 464 site and 95 Windows tests (2 skipped by default), lint, build, smoke, contrast, pages, modes, seven visitors, and `scripts/motion-check.mjs`.
- **Not checked:** real Safari and Firefox, and a real low-cost phone.

## Before that: school-first website, downloads, practice mock, BECE (25 Dec 2026)
- **Branch:** `feat/phase-26-school-site`, cut from `main`. Merged (`main` = `397f76a`) and live since 25 Dec 2026; tag `school-box-v0.3.8` published the same day. No database change.
- **Done:** a new home page led by the school (`docs/LANDING_SECTIONS.md`); GradePath Student open to download and School Box behind the owner's code (`docs/DOWNLOADS.md`); a **Check for updates** button in GradePath Student; a practice mock on the JAMB mock page (1 to 4 subjects, 10, 20 or 40 questions each, answers explained as you go; counts as a practice set, not the weekly mock); BECE with 60 original questions in 6 subjects, not yet checked by a teacher; seven made-up visitors (`scripts/site-testers.mjs`).
- **Put aside at the owner's word:** result-checking PINs, unfinished and untested, on the local branch `parked/result-pins`.
- **Checked:** 460 site and 95 Windows tests (2 slower window tests are skipped by default), lint, build, smoke, contrast, the pages and modes browser scripts, and all seven visitors. The update button was tried against a pretend updater.
- **Not checked:** real Safari and Firefox; an installed Student app updating itself with the new button.
- **After release:** the GitHub checks passed. Live: 8 pages at 390 and 1280 px with no errors, BECE and the practice mock work, and the page offers 0.3.8. The release has both installers and both update files. The published installers were not opened.
- **School Box download is closed on the site** (the owner's choice) until the code is set. The project is `gradepath` in Vercel team `favour12`; the connected Vercel account can't reach it.
- **Exact next step:** the owner sets `GRADEPATH_SCHOOL_BOX_CODE` for Production in Vercel and redeploys; then try a wrong and a right code on `/download`. Push this note with the next piece of work, to save a Vercel deployment.
- **Open question:** School Box's installer is still public on GitHub for anyone with the direct link. Close that too?

## Earlier checkpoint: redesign, and a hard question batch (25 Dec 2026)
- **Branch:** `feat/phase-25-redesign`, cut from `main`. Merged (`main` = `08063c1`) and live on both sites since 25 Dec 2026. No database change.
- **Done:** navy, blue and amber in place of red and black, with green, amber, red and blue kept for meaning; loading shapes in the student site, School management and Super Admin; School management's menu folds into groups with icons, and Super Admin's is grouped; a shorter student overview; favicon in Super Admin; copyright year; a 404 page for both sites; success and error messages everywhere, which follow the person if the line is out of sight; the logo, phone numbers and emails are links.
- **Checked:** 458 site tests, 18 browser scripts, lint, build, smoke, contrast; light, dark, phone and PC pictures. School Box: its Windows tests passed; one server-start test timed out while other suites ran, and passed alone.
- **Questions:** 290 new ones, all marked hard, inside the JAMB 2027 syllabus map: Mathematics 51, Physics 50, Use of English 44, Chemistry 36, Biology 32, Economics 23, Principles of Accounts 21, Geography 17, Commerce 16. The bank has 2,818 of 20,000, **0 approved, 0 published**, so students on the website don't see them yet.
- **After release:** the GitHub checks passed. Live: 6 style and icon files match, and 9 pages at 390 and 1280 px open with no errors, the 404 pages among them. Not checked live: signed-in screens. Windows apps 0.3.7 published the same day (tag `school-box-v0.3.7`, `main` = `4a9dede`): School Box and Student installers, with matching sizes in the update files. Both were opened when packaged on this PC. School Box's own screens are now blue instead of red. Not tried: the downloaded installers, or updating an installed copy.
- **Exact next step:** a named teacher checks the new batches (`node scripts/qbank/review.mjs sheet mathematics maths.csv`).
- **Open question:** GradePath's own public email and phone, for the footers (`CONTACT` in `workspace-kit.js`); nothing shows until they are given.

## Earlier checkpoint: starting a school without getting stuck (25 Dec 2026)
- **Branch:** `feat/phase-24-school-start`, cut from `feat/phase-23-school-on-this-pc`. Merged (`main` = `a402345`), live, and tag `school-box-v0.3.6` published, all on 25 Dec 2026. No database change.
- **Reported by the owner on 0.3.5:** no session could be picked in Year and terms (none had been added, and the page didn't say so), and no way to change from university to secondary school was found (it was only in School setup).
- **Done:** Year and terms asks for the school year first, filled in with this year's; the term form appears after it, and the first term becomes the current one. Settings starts with Type of school. On one computer, Settings no longer offers a password or signing out.
- **Checked:** 458 site and 94 Windows tests, 17 browser scripts, lint, build, and the School management window test, which now does both of these. The Student app packaged from 0.3.5 switches modes both ways and keeps the choice.
- **After release:** 458 site and 94 Windows tests passed on the merge, and the GitHub checks passed. Both sites deployed and answer, and `/school` carries the new code. The release has both installers and update files at 0.3.6. The published installers were not opened.
- **Exact next step:** the owner updates the installed apps. Push this note with the next piece of work, to save a Vercel deployment.
- **Open question:** none new.

## Earlier checkpoint: school management on this computer (25 Dec 2026)
- **Branch:** `feat/phase-23-school-on-this-pc`, cut from `feat/phase-22-education-modes`. Merged (`main` = `567a87c`), live, and tag `school-box-v0.3.5` published, all on 25 Dec 2026. No change to the live database.
- **Done:** in School Box for Windows, School management is a button at the top right of every screen. It opens the school's own records on that computer, already in, with no internet. School name in Settings, copies made automatically and under Backups, and a way to put a copy back. The unreadable button on the website's "not open yet" page is fixed too. Version set to 0.3.5. Details and limits: `docs/SCHOOL_ON_THIS_PC.md`.
- **Checked:** 458 site and 94 Windows tests, both desktop window tests, 2 browser scripts (import, school app), lint, build. The packaged 0.3.5 app passed its own check and the School management window test (it failed once while three other suites ran at the same time, and passed alone). One small guard was added after packaging: an update can't install while School management is open.
- **Not checked:** installing 0.3.5 over 0.3.4, printing from the window, another computer.
- **After release:** 458 site and 94 Windows tests passed on the merge, and the GitHub checks passed. Both sites deployed and answer; the `/school` button is readable. The release has both installers and both update files at 0.3.5. A Student app packaged here from the same code opens its workspace, notes, practice and JAMB pages.
- **Exact next step:** the owner updates the installed apps. Push this note with the next piece of work, to save a Vercel deployment.
- **Open question:** should school management on one computer need a paid plan? It doesn't now.

## Earlier checkpoint: education modes (25 Dec 2026)
- **Branch:** `feat/phase-22-education-modes`, cut from `feat/phase-21-design-and-settings`. Merged (`main` = `8af10ec`) and live since 25 Dec 2026. No database change.
- **Done:** the mode is chosen in Settings; each mode has its own dashboard, menu, words and Study Room; My courses gives University mode a semester without any institution; CA and exam marks in School results; course filter, set length and bookmarks in Practice. Details and limits: `docs/EDUCATION_MODES.md`.
- **Checked:** 458 site and 91 Windows tests (the desktop window test is skipped by default), lint, build, smoke, 18 browser scripts. After those, a layout fix to the CA and exam boxes on phones; the modes script (phone and PC) and the design tests were run again.
- **After release:** 458 site tests passed on the merge. Live: 15 script and style files match (`sw.js` differs only in its version label), and at 390 and 1280 px starting a semester, switching both ways and reloading kept each mode's records, with no errors.
- **Exact next step:** the Windows apps get this in their next release (0.3.5), when the owner asks for it. Push this note with the next piece of work, to save a Vercel deployment.
- **Open question:** none.

## Earlier checkpoint: design pass, Settings, school management in School Box, Super Admin app (25 Dec 2026)
- **Branch:** `feat/phase-21-design-and-settings`, cut from `feat/phase-20-practice-school`. Merged with phase 20 (`main` = `d1eab52`) and live since 25 Dec 2026; tag `school-box-v0.3.4` released the same day. No database change.
- **Fault in 0.3.3, fixed here:** the offline study helper in School Box and GradePath Student gives no answers. Phase 18 joined the site's scripts and the helper still looked for them by name; a list added for search tripped it too. `school-box/scripts/check-shared.mjs` now asks the packaged copy a question, and the build stops if it can't answer.
- **Done:** spacing and wording on every screen, a Settings button in both apps, School management inside School Box for Windows, a Super Admin app for Windows, version 0.3.4. Details, checks and limits: `docs/DESIGN_PASS.md`, `docs/WINDOWS_APPS.md`.
- **After release:** 451 site and 91 Windows tests and 17 browser scripts passed before the merge, whose code is the same. Live: 25 site files and 3 Super Admin files match, 6 pages at 390 and 1280 px with no errors, Settings keeps a choice, `/school` says accounts aren't open. Installed 0.3.3 copies find 0.3.4 for both apps. The release build asks the packaged helper a question before it packages. **Not checked:** the published installers themselves, a real sign-in.
- **Exact next step:** nothing that can be built without the owner (`docs/MASTER_PROMPT_AUDIT.md`). Push this note with the next piece of work, to save a Vercel deployment.
- **Open question:** none.

## Earlier checkpoint: a practice school, and the position students see (24 Dec 2026)
- **Branch:** `feat/phase-20-practice-school`, cut from `feat/phase-19-windows-0.3.3`. Committed, not pushed (Vercel's deployment limit), not merged, not live. No database change.
- **Done:** `TRY-SCHOOL.cmd` (or `npm run try-school`) starts a made-up school in memory on this PC only, with one button each for the owner, teacher, bursar, student and parent (`docs/SCHOOL_BOX_ONLINE.md`).
- **Found and fixed on the way:** since migration 023 a student's own page and report card worked out the class position and class average from that student alone, so everyone saw "1st of 1". The school and parents saw the right figures. No school was affected: school accounts are off.
- **Checked:** 447 site tests (1 new, fails without the fix), lint, build, 3 browser scripts, every page for the owner, teacher and bursar in the practice school, and register, publish, student and parent there.
- **Exact next step:** after about 22:10 UTC on 25 Dec 2026, with the owner's yes, merge into `main`, push once, and check the live sites.
- **Open question:** put the position fix live when Vercel allows it?

## Earlier checkpoint: School Box and GradePath Student 0.3.3 (24 Dec 2026)
- **Branch:** `feat/phase-19-windows-0.3.3`. Merged (`main` = `cc399b0`); tag `school-box-v0.3.3`, published 24 Dec 2026. Only the version changed; the release brings the installed apps up to date with `main`.
- **Checked:** all School Box tests, and the desktop window test that is normally skipped. The startup test ran out of its 15 s once with three groups running together, then passed alone three times and with its group. Both apps were packaged here and opened; the Study room was tried with the real site. GitHub's release run passed. The real updater on 0.3.2 finds 0.3.3 for each app, and 0.3.3 finds nothing newer.
- **Not checked:** installing the published files, or an installed 0.3.2 updating itself.
- **Vercel:** both deployments of `cc399b0` were refused ("Deployment rate limited, retry in 24 hours"). The sites stay on `e881aab`, which has the same website code. Every pushed branch also uses up deployments, so push less often.
- **Exact next step:** push this commit once the limit has passed (after about 22:10 UTC on 25 Dec 2026). Then nothing that can be built without the owner (`docs/MASTER_PROMPT_AUDIT.md`).
- **Open question:** none.

## Earlier checkpoint: faster loading on slow connections (24 Dec 2026)
- **Branch:** `feat/phase-18-faster-loading`, cut from `feat/phase-17-school-review`. Merged (`main` = `e881aab`) and live since 24 Dec 2026. No database change.
- **Done:** the build joins the pages' scripts and styles into a few files; history and formula calculators, and the text font on a first visit, wait until the page works. Details, measurements and limits: `docs/PAGE_LOADING.md`.
- **Checked:** 446 site tests (4 new), lint, build, all 17 browser scripts, the built site's 23 pages, and opening it offline. After a last message for lost downloads, 10 related tests and the search, pages and school app scripts were run again. School Box: only the 8 study room and student app tests. The live site was checked and timed after release. **Not checked:** a real phone, a real sign-in.
- **Exact next step:** none that can be built without the owner. Waiting on plan prices, a teacher to approve the JAMB questions, and the email and SMS accounts (`docs/MASTER_PROMPT_AUDIT.md`).
- **Open question:** none.

## Earlier checkpoint: "under review" for new schools (24 Dec 2026)
- **Branch:** `feat/phase-17-school-review`, cut from `feat/phase-16-staff-choices`. Merged (`main` = `9231cb6`) and live since 24 Dec 2026. Needs migration 029, in production since 24 Dec 2026 after a rehearsal and the backup `pre-029-20261224` (`docs/RELEASE_029.md`).
- **Done:** in Super Admin, someone can put their name on a new school while checking it, put it back, or take it over from someone else; nobody else can decide meanwhile. The owner sees that it is being checked. Details and limits: `docs/SUPER_ADMIN.md`.
- **Found and fixed on the way:** a school's own activity log showed the email of the GradePath person who approved it; it now says "GradePath". On a school sent in again, last time's decision looked like the current one.
- **Checked:** 442 site tests (1 new, 2 extended), lint, build, all 17 browser scripts, the undo of 029. After two last wording fixes, only the Super Admin, design and asset tests and the Super Admin and school app scripts were run again. **Not checked:** the app against the Neon copy; School Box desktop tests weren't run, as nothing there changed.
- **Exact next step:** with the owner's yes, make the student site ready sooner on slow connections, on a new branch. On this PC's slow connection the home page shows in about 2 s but isn't ready to use for about 14 s: it fetches 72 files (695 KB), mostly scripts (`docs/RELEASE_029.md`).
- **Open question:** build that next?

## Earlier checkpoint: staff notifications and arranging Today (24 Dec 2026)
- **Branch:** `feat/phase-16-staff-choices`, cut from `feat/phase-15-school-trends`. Merged (`main` = `e9d93fe`) and live since 24 Dec 2026, hidden until school accounts are on. Needs migration 028, in production since 24 Dec 2026 after a rehearsal and the backup `pre-028-20261224` (`docs/RELEASE_028.md`).
- **Done:** a Notifications page for staff, notices when something needs a decision or is answered, choices for each kind, and moving or hiding parts of Today. Details and limits: `docs/STAFF_CHOICES.md`.
- **Found and fixed on the way:** staff notices were stored but shown nowhere in School Box; the first address chosen for them was already used for parent notices.
- **Checked:** 441 site tests (6 new), lint, build, all 17 browser scripts (`e2e-notices.mjs` is new), the undo of 028. After a last spacing fix only the design tests and the notices and design scripts were run again. **Not checked:** speed on Neon, a real email; School Box desktop tests weren't run, as nothing there changed.
- **Exact next step:** with the owner's yes, gap 9 in `docs/MASTER_PROMPT_AUDIT.md` on a new branch: an "under review" step for new schools in Super Admin.
- **Open question:** build the "under review" step next?

## Earlier checkpoint: school trends, and fees by programme (24 Dec 2026)
- **Branch:** `feat/phase-15-school-trends`, cut from `feat/phase-14-growth-and-history`. Merged (`main` = `108931a`) and live since 24 Dec 2026, hidden until school accounts are on. No database change.
- **Done:** a Trends page in School Box (attendance, published averages, fees and student numbers, term by term, against the same term last year); fees by programme there and on School fees. Super Admin's bar chart moved into `workspace-kit.js`, so both use one. Details and limits: `docs/TRENDS.md`.
- **Found and fixed on the way:** looking up each invoice's programme one at a time took 8 s of the page's 11 s with 12,000 invoices; the page now takes about 4 s.
- **Checked:** 435 site tests (6 new), lint, build, all 16 browser scripts (`e2e-trends.mjs` is new). **Not checked:** speed with 12 full terms, or on Neon; School Box desktop tests weren't run, as nothing there changed.
- **Exact next step:** with the owner's yes, gap 8 in `docs/MASTER_PROMPT_AUDIT.md` on a new branch: staff choose which notifications they get, and rearrange Today.
- **Open question:** build staff notification choices next?

## Earlier checkpoint: growth figures, and old values in the logs (24 Dec 2026)
- **Branch:** `feat/phase-14-growth-and-history`, cut from `feat/phase-13-import-export`. Merged (`main` = `db167b5`) and live since 24 Dec 2026. No database change.
- **Done:** a Growth page in Super Admin (joined, used, came back, quiet schools); both activity logs say what a value was before, including changed marks. Super Admin never gets a school's values. Details and limits: `docs/GROWTH_AND_HISTORY.md`.
- **Found and fixed on the way:** the school log showed an internal code for the term and nothing under About for scores; growth took 7.6 s with 300,000 records (now about 2.5 s).
- **Checked:** 429 site tests (9 new), lint, build, all 15 browser scripts. Three (`e2e-pages`, `e2e-payroll`, `e2e-institutions`) timed out loading pages while a speed test was using the PC, and passed when run again without it. **Not checked:** speed on Neon; School Box tests weren't run, as nothing there changed.
- **Exact next step:** with the owner's yes, gap 7 in `docs/MASTER_PROMPT_AUDIT.md` on a new branch: school trends over time, and fees by programme.
- **Open question:** build school trends and fees by programme next?

## Earlier checkpoint: import and export built (24 Dec 2026)
- **Branch:** `feat/phase-13-import-export`, cut from `fix/phone-switch-highlight`. Merged (`main` = `9ce421c`) and live since 24 Dec 2026, hidden until school accounts are on. Needs migration 027, in production since 24 Dec 2026 after a rehearsal and the backup `pre-027-20261224` (`docs/RELEASE_027.md`).
- **Done:** students and staff from Excel or CSV with a preview, problems by row, and safe updates; staff invites carry the person's record; downloads by role in Excel or CSV, or all in one file. It replaces the paste box on Students.
  Details and limits: `docs/IMPORT_EXPORT.md`.
- **Checked:** 420 site tests (15 new), 87 School Box tests (1 skipped: it needs a display), lint, build, all 15 browser scripts (`e2e-import.mjs` is new), the undo of 027. **Not checked:** the files in Excel itself (it would not run unattended here).
- **Exact next step:** with the owner's yes, the next gap in `docs/MASTER_PROMPT_AUDIT.md` on a new branch: Super Admin growth figures, and what a value was before in the activity log.
- **Open question:** build the Super Admin gaps next?
- **Waiting for the owner:** a real sign-in on both sites, and that Super Admin's Health shows 27; opening a downloaded file in Excel once.

## Earlier checkpoint: search, the noticed issues, and one design everywhere (24 Dec 2026)
- **Branch:** `feat/phase-12-global-search`, cut from `feat/phase-11-document-centre`. Merged and live since 24 Dec 2026. No database change of its own, but it needs migration 026, which is in production since 24 Dec 2026.
- **Done:** search (`docs/SEARCH.md`). Billing 2,000 students takes 14 s instead of 50 s. Parents are told when a document is shared. Page names in help text match the menu.
  The owner's design list and seven pictures applied to School Box online, teacher, student and parent pages: rules and what is not done in `docs/DESIGN.md`.
- **Found and fixed on the way:** choosing another class threw away typed scores without asking; the answer to Save showed out of sight on long pages; the search script crashed when the shared code didn't arrive on a weak network;
  sort arrows were read aloud by screen readers.
- **Checked:** 405 site tests, 87 School Box tests (1 skipped: it needs a display), lint, build, all 14 browser scripts (`e2e-design.mjs` is new). `e2e-pages` failed once in the last full round, for the weak-network reason above; it passes since the fix.
- **Rehearsed (24 Dec 2026):** 026 on the Neon copy, all good; then applied to production after the backup `pre-026-20261224` (`docs/RELEASE_026.md`). The live sites run the new code and were checked.
- **Not checked:** search with 20,000 rows; the design with real users.
- **Exact next step:** the owner looks at the new design. Phases 11 and 12 are live since 24 Dec 2026 (`main` = `28bfd57`). The phone highlight fix is live too (`main` = `d36e566`). Current branch: `fix/phone-switch-highlight`, which adds only these notes. Next, with the owner's yes: bulk import and export (CSV and Excel) on a new branch.
  After that, the next gap in `docs/MASTER_PROMPT_AUDIT.md` is bulk import and export.
- **Open question:** should bulk import and export be built next?

## Earlier checkpoint: Document Centre built (24 Dec 2026)
- **Branch:** `feat/phase-11-document-centre`, cut from `feat/phase-10-approval-centre`. Merged and live since 24 Dec 2026; migration 026 is in production.
- **Done:** letters, certificates, transcripts and fee statements made from the school's records, with templates, numbers, versions, withdrawing and sharing with students, parents and staff.
  Details and limits: `docs/DOCUMENT_CENTRE.md`.
- **Found and fixed before release:** the live site's gateway didn't know the new student and parent addresses, so shared documents would have failed there; hidden parts of the page printed as an extra blank sheet.
- **Checked:** 394 site tests, lint, build, all 12 browser scripts (one is new), the undo, and 20,000 documents. **Not checked:** 026 on Neon.
- **Exact next step:** with the owner's yes, rehearse 026 on the Neon copy `rehearse-014-015-20261223`. Then ask again before a backup and production (the branch limit is full, so an old backup would have to go), and before merging.
- **Waiting for the owner:** a real sign-in on both sites, and that Super Admin's Health shows 25.

## Earlier checkpoint: Approval Centre built (24 Dec 2026)
- **Branch:** `feat/phase-10-approval-centre`, cut from `fix/mode-links` (whose code is live). Merged into `main` (`19dd095`) and live. No database change.
- **Done:** one page with everything waiting for a person (results, money, leave, payroll, journals), what they asked for, and their latest decisions; Today counts the same things,
  now with money requests. It replaces the Approvals page; each part's own page still works. Details and limits: `docs/APPROVAL_CENTRE.md`.
- **Found and fixed:** the results list took 8 s with 300 subjects waiting (now 1.4 s), because the row rules on submissions were checked again for every class and subject.
- **Checked:** 382 site tests, lint, build, all 11 browser scripts (one is new).
- **Live (24 Dec 2026):** both deployments completed; the live files match, pages open without errors, and a signed-out visitor is refused. **Not checked:** the page itself on the live site, since school accounts are off.
- **Exact next step:** with the owner's yes, build the Document Centre (`docs/MASTER_PROMPT_AUDIT.md`) on a new branch cut from this one.
- **Waiting for the owner:** a real sign-in on both sites, and that Super Admin's Health shows 25.

## Earlier checkpoint: links open the right page (24 Dec 2026)
- **Branch:** `fix/mode-links`, cut from `feat/phase-9-accounting` (whose code is live). Merged into `main` (`7310203`) and live. No database change.
- **Done:** `/exam-prep` and `/school-results` open in Secondary mode, `/cgpa-calculator` and `/final-year-projects` in University mode, whatever was chosen before. Which page
  belongs to which mode is now in `routes.js` only. Following a link saves nothing for a new visitor; the mode buttons work as before.
- **Checked:** 373 site tests, lint, build, all 10 browser scripts (the pages script now opens these links as a new visitor, goes back, and switches mode).
- **Live (24 Dec 2026):** both deployments completed; on the live site a new visitor gets the right page from all five links, and the University button still works.
- **Exact next step:** with the owner's yes, build the Approval Centre (`docs/MASTER_PROMPT_AUDIT.md`) on a new branch cut from this one.
- **Waiting for the owner:** a real sign-in on both sites, and that Super Admin's Health shows 25.

## Earlier checkpoint: school accounting built (24 Dec 2026)
- **Branch:** `feat/phase-9-accounting`, cut from `feat/phase-8-membership-privacy`. Merged into `main` (`a5b51dd`) and live. The production database is at 025.
- **Done:** migration 025, `server/accounting.mjs`, `accounting-ui.js`: books that write themselves from the school's money records, journals with a second person,
  four statements, closing and reopening. Optional module, off until the owner opens the books. New role: Bookkeeper. Details and limits: `docs/ACCOUNTING.md`.
- **Checked:** 372 site tests, lint, build, all 10 browser scripts, the undo. Billing 400 students took 6.6 s before the books opened and 7.1 s after.
- **Rehearsed on Neon (24 Dec 2026):** 025 applied to `rehearse-014-015-20261223`, checked, undo proved (`docs/RELEASE_025.md`).
- **Two people at once:** 5 races on the Neon copy, all correct (`docs/RELEASE_025.md`). **Not checked:** the site itself on Neon with 025.
- **In production (24 Dec 2026):** `pre-009-20261221` deleted at the owner's request, backup `pre-025-20261224` made, 025 applied and checked (`docs/RELEASE_025.md`).
- **Trap handled:** in SQL, a missing value compared with a list is neither true nor false; journals between two school-made accounts were refused until that was covered.
- **Seen, not changed:** billing is one student at a time, so 2,000 students in one go takes about 28 s here, with or without accounting.
- **Live (24 Dec 2026):** both deployments completed and checked (`docs/RELEASE_025.md`).

## Earlier checkpoint: memberships and accounts made private (24 Dec 2026)
- **Branch:** `feat/phase-8-membership-privacy`, cut from `feat/phase-7-release`. Merged into `main` and live.
- **Done:** migration 024. Only staff of a school can list who works there. An account is visible to its owner, to people of the same school, centre or organisation, to GradePath
  staff, and to sign-in itself; nobody changes accounts from inside a school. Outsiders can no longer add themselves to a school as a parent or student in raw SQL.
- **Traps handled:** hiding members would have made every school look new, so any outsider could have become its owner; and a hidden account would have looked deleted, which unlocks
  locked marks. Small lookups answer those two questions truthfully. Neon's owner isn't a superuser, so `SET app.platform` can't be written on a function there: they switch and restore inside.
- **Fixed on the way (already live before today):** when a lost connection returned, My school and similar pages redrew themselves and closed a mock being written. Answers were kept.
- **Checked:** 361 site tests, lint, build, all 9 browser scripts, the undo, the 2,000-student load check, and 100,000 accounts (lookups 1 to 14 ms, before under 1).
  **Not checked:** the site running against Neon with 024, the School Box Windows app (not touched).
- **Limits:** staff of one school can still read each other's whole account row in raw SQL, password hash included, because sign-in uses the same database login.
- **New master prompt compared with the code:** `docs/MASTER_PROMPT_AUDIT.md`. The largest gap is double-entry accounting.
- **Rehearsed on Neon (24 Dec 2026):** applied to `rehearse-014-015-20261223`, checked, undo proved (`docs/RELEASE_024.md`).
- **In production (24 Dec 2026):** `pre-010-20261223` deleted at the owner's request, backup `pre-024-20261224` made and checked, 024 applied and checked.
- **Live (24 Dec 2026):** `main` `39a1952`, both Vercel projects, checked (`docs/RELEASE_024.md`). `GRADEPATH_SCHOOLS` was not touched.
- **Open, needs the owner:** a real sign-in on both sites, and that Super Admin's Health page shows 24.

## Earlier checkpoint: GradePath 2.0, Phase 7 released (24 Dec 2026)
- **Branch:** `feat/phase-7-release`, cut from `feat/phase-6-quality`. It holds every branch since 3d. Documents only on top of Phase 6.
- **Done:** the release plan (`docs/RELEASE_020_023.md`) and the completion report (`docs/COMPLETION_REPORT.md`: 27 of 39 features fully built).
  Today's live code was tested against a database at 023: only school features and version checks fail, so the database can safely go first.
- **Rehearsed on Neon (24 Dec 2026):** `upgrade-verify-20261222` deleted at the owner's request; 020 to 023 applied to the rehearsal copy, checked, and the way back proved.
- **In production (24 Dec 2026):** backup `pre-020-20261224`, then 020 to 023 applied and checked. 
- **Live (24 Dec 2026):** `main` `59c6250`, both Vercel projects. `GRADEPATH_SCHOOLS` was not touched.
- **Not done, needs the owner:** a real sign-in on both sites, and the list before launch in `docs/RELEASE_020_023.md`.
- **Open:** raw SQL can still list a school's memberships, and `users` has no row rules (`docs/RELEASE_020_023.md`). Many people at once on Neon is not measured.
- **Exact next step:** the owner signs in to both sites and checks Super Admin's Health page. Then the launch list, or the fix for memberships and `users` in raw SQL.

## Earlier checkpoint: GradePath 2.0, Phase 6 quality (24 Dec 2026)
- **Branch:** `feat/phase-6-quality`, cut from `feat/phase-5-jamb`. Not merged, not live.
- **Done:** the database itself refuses anyone who doesn't belong to a school (finding 13, migration 023); a permanent test over every school table and role;
  a load check with 2,000 students, and the slow pages fixed; accessibility checks; School Box's updater dependency (finding 11). See `docs/QUALITY_REPORT.md`.
- **Checked:** 355 site tests, 87 School Box tests, lint, both builds, all 9 browser scripts. **Not checked:** Neon, Vercel, a real screen reader, a real phone.
- **Good to know:** the browser scripts need Playwright, which isn't in any package file, so `npm install` in `school-box` removes it. Put it back there with
  `npm install --no-save --ignore-scripts playwright@1.65.1`, the version that matches the browser already on this PC. Accessibility checks also need axe-core, see `scripts/axe.mjs`.
- **Exact next step:** Phase 7 release preparation on `feat/phase-7-release`.

## Earlier checkpoint: GradePath 2.0, Phase 5 JAMB for schools (24 Dec 2026)
- **Branch:** `feat/phase-5-jamb`, cut from `feat/phase-3e-school-app`. Not merged, not live.
- **Done:** candidates and their subjects, scheduled online mocks marked on the server, class comparison with School Box mocks beside them, a JAMB tab for students
  and parents. See `docs/JAMB_SCHOOLS.md`. Students' own practice is unchanged and private.
- **Fixed:** the Vercel gateway now passes on the student and parent Courses pages (404 on the live site until this is merged), with a test over every school, student and parent route.
- **Database:** migration 022 is tested on PGlite, up and down. **Not in production.** 020, 021, 022 in that order, before this code.
- **Checked:** lint 254 files, build, 351 site tests, and `e2e-jamb`, `-institutions` (CBT centres share the exam screen), `-school-app`. **Not checked:** Neon, load, screen readers.
- **Open:** online mocks have 76 to 86 questions, not 180, until a teacher approves more.
- **Exact next step:** Phase 6 quality on `feat/phase-6-quality`.

## Earlier checkpoint: GradePath 2.0, Phase 3e School Box online (24 Dec 2026)
- **Branch:** `feat/phase-3e-school-app`, cut from `feat/phase-3d-payroll`. Not merged, not live.
- **Done:** the staff app at `/school`: own sign-in, menu by role with an address for each page, "Waiting for you" on Today, pinned pages, a school-wide menu,
  and the school's badge, colour and logo. The staff screens moved off the student site. See `docs/SCHOOL_BOX_ONLINE.md`.
- **Database:** migration 021 (the plan said none) is tested on PGlite, up and down. **Not in production.** 020 then 021 must go in before this code. JAMB takes 022.
- **Checked:** lint 248 files, build, 344 site tests, and seven browser scripts (`e2e-school-app`, `-approvals`, `-finance`, `-institutions`, `-payroll`,
  `-super-admin`, `-university`). **Not checked:** Neon, load, screen readers.
- **Found:** the Vercel gateway doesn't pass on the student and parent Courses pages, so those pages fail on the live site. To be fixed with Phase 5.
- **Exact next step:** Phase 5 JAMB on `feat/phase-5-jamb` (migration 022).

## Earlier checkpoint: GradePath 2.0, Phase 3d staff and payroll (24 Dec 2026)
- **Branch:** `feat/phase-3d-payroll`. Not merged, not live.
- **Done:** staff leave, teaching workload, salaries, payroll and payslips; a Payroll Officer role; two optional modules. See `docs/STAFF_AND_PAYROLL.md`.
- **Database:** migration 020 is tested on PGlite, up and down. **Not in production and not rehearsed on Neon.** It must go in before this code. The Neon project is at
  its 10-branch limit, so one old branch has to be freed before a backup (ask the owner).
- **Checked:** lint 241 files, build, 337 site tests, `e2e-payroll` and `e2e-finance`. **Not checked:** Neon, load, screen readers.
- **Overnight, at the owner's request ("build all and don't stop till you are done"):** the remaining phases follow, each on its own branch cut from the one before.
- **Exact next step:** Phase 3e, the School Box online app, on `feat/phase-3e-school-app`.

## Earlier checkpoint: GradePath 2.0, Phase 4 Super Admin (24 Dec 2026)
- **Branch:** `feat/phase-4-super-admin`, cut from `feat/phase-3c-finance`. **Merged into `main` (`ae4d9de`) with 3a to 3c and live on 24 Dec** at the owner's request. The separate Super Admin app is not deployed. Built before 3d at the owner's request.
- **Done:** Super Admin as its own program (`admin/`, `npm run super-admin`) with its own cookie, authenticator codes, short sessions and three staff levels;
  school approval; support tickets; account suspension; announcements; modules by plan or school; health; activity log; settings. The old admin cards and
  routes on the student site are off. See `docs/SUPER_ADMIN.md`. This closes audit findings 6 and 7.
- **Also fixed:** the Vercel gateway dropped everything after `?`, so on the live site the practice leaderboard ignores its filters until this is merged;
  the school address field's rule was invalid; two scholarships approved in the same moment could be applied in either order.
- **Database:** 016 to 019 were rehearsed on a Neon copy, up and down, on 24 Dec (`docs/MIGRATIONS_016_019.md`). **In production since 24 Dec**, backup branch `pre-016-20261224`. They had to go in before this code: sign-in on the
  student site reads a column that 019 adds.
- **Checked:** lint 236 files, both builds, 328 site tests, and five browser scripts (`e2e-super-admin`, `-finance`, `-approvals`, `-institutions`, `-university`). **Not checked:** Neon, a real Vercel deployment, load, screen readers. School Box tests weren't run again (no School Box file changed).
- **Exact next step:** Phase 3d HR and payroll on `feat/phase-3d-payroll`, cut from this branch (migration 020): leave, workload, salary structures, payroll
  periods. Only people with the salary permission can read salaries, tested in direct SQL. The bursar role doesn't get it by itself.
- **Open:** until the Super Admin app is deployed there are no admin screens anywhere; school accounts stay off. The Vercel project `gradepath-super-admin` is linked to GitHub with folder `admin` (24 Dec) and answers at `https://project-wwpz7.vercel.app`, now running with all five settings and its own `gradepath_admin` login. Checked live: a made-up sign-in is refused (401), signed-out requests are refused (401), another site's request is refused (403). **Password only, for now (owner's decision, 24 Dec):** `GRADEPATH_ADMIN_PASSWORD_ONLY` names the owner's account, so it signs in without a phone code (branch `feat/admin-password-only`, merged as `2208447` and live; 329 site tests and the Super Admin browser script pass). **Before launch:** the owner adds an authenticator with the setup code, then delete `GRADEPATH_ADMIN_PASSWORD_ONLY` and `GRADEPATH_ADMIN_SETUP_CODE` in Vercel, redeploy, and add a second Super Admin. The owner signed in on 24 Dec. All five settings are Production only; `DATABASE_URL` and `GRADEPATH_ADMIN_KEY` are saved as Secret. The setup code stays readable until the owner adds an authenticator.

## Earlier checkpoint: GradePath 2.0, Phase 3c school finance (24 Dec 2026)
- **Branch:** `feat/phase-3c-finance`, cut from `feat/phase-3b-results-approval`. Not merged.
- **Done:** reversals, refunds, discounts, scholarships and expenses that one person asks for and another approves; other income, vendors, categories,
  budgets, statement; a Money tab. See `docs/SCHOOL_FINANCE.md`. This closes audit finding 3.
- **Database:** migration 018 is tested on PGlite, up and down. **Applied to production on 24 Dec** (`docs/MIGRATIONS_016_019.md`). 016, 017 and 018 must go in before this code.
- **Checked:** lint 225 files, build, 311 site tests, and four browser scripts (`e2e-finance`, `-approvals`, `-institutions`, `-university`), down to 360 px in dark theme.
- **Not checked:** Neon, load, screen readers. School Box tests weren't run again (no School Box file changed).
- **Exact next step:** Phase 3d HR and payroll on `feat/phase-3d-payroll`, cut from this branch (migration 019): leave, workload, salary structures, payroll
  periods. Only people with the salary permission can read salaries, tested in direct SQL. The bursar role doesn't get it by itself.
- **Open:** owner decides when to rehearse and apply 016 to 018.
- **Vercel:** an empty project for the Super Admin app was created on the owner's free (Hobby) account at the owner's request. It has no code, Git link,
  secrets or database access. Connect it only when Phase 4 is built and tested; its build settings must point to the Super Admin app, not the student site.

## Earlier checkpoint: GradePath 2.0, Phase 3b results approval (24 Dec 2026)
- **Branch:** `feat/phase-3b-results-approval`, cut from `feat/phase-3a-programmes`. Not merged.
- **Done:** approval steps set by the school, for class results and courses; nobody approves their own marks or two steps; frozen marks; no publishing
  without approval; an Approvals tab and settings. See `docs/RESULTS_APPROVAL.md`. This closes audit finding 4 for schools that set steps.
- **Database:** migration 017 is tested on PGlite, up and down. **Applied to production on 24 Dec** (`docs/MIGRATIONS_016_019.md`). 016 then 017 must go in before this code.
- **Checked:** lint 221 files, build, 305 site tests, and three browser scripts (`scripts/e2e-approvals.mjs`, `-institutions`, `-university`), down to 360 px in dark theme.
- **Not checked:** Neon, load, screen readers. School Box tests weren't run again (no School Box file changed).
- **Exact next step:** Phase 3c finance on `feat/phase-3c-finance`, cut from this branch (migration 018): discounts, scholarships, refunds and reversals that a
  second person approves, expenses, vendors, other income, budgets, statements.
- **Open:** owner decides when to rehearse and apply 016 and 017.

## Earlier checkpoint: GradePath 2.0, Phase 3a programmes and courses (24 Dec 2026)
- **Branch:** `feat/phase-3a-programmes`, cut from `feat/phase-2-foundation`. Not merged.
- **Done:** programmes, levels, courses, credit units, registration, course marks, GPA and CGPA, academic record, and a school's own names for terms and the
  head. See `docs/PROGRAMMES_AND_COURSES.md`. Also fixed: an account that had entered marks later locked couldn't be deleted.
- **Database:** migration 016 is tested on PGlite, up and down. **Applied to production on 24 Dec** (`docs/MIGRATIONS_016_019.md`). It must go in before this code is deployed.
- **Checked:** lint 217 files, build, 299 site tests, and the school and university screens in a real browser (`scripts/e2e-institutions.mjs`,
  `scripts/e2e-university.mjs`), down to 360 px in dark theme.
- **Not checked:** Neon, speed with thousands of students, screen readers. School Box tests weren't run again (no School Box file changed).
- **Exact next step:** Phase 3b on `feat/phase-3b-results-approval`, cut from this branch: submit, review, approve and publish, for both class results and
  courses, with the stages set by the school (migration 017). No one can approve their own submission.
- **Open:** owner decides when to rehearse and apply 016; award classes and grades need checking against a real handbook.

## Earlier checkpoint: GradePath 2.0, Phase 2 foundation (23 Dec 2026)
- **Branch:** `feat/phase-2-foundation`, cut from `feat/phase-1-erp-audit`. Merged into `main` (`006c0da`) at the owner's request on 23 Dec 2026 and live. To undo: revert that merge commit.
- **Done:** staff who are suspended or have left are locked out; roles and permissions; campuses, departments and kinds of institution; module
  switches; campus transfers for students and staff; activity log; screens for all of it. Audit findings 1, 2, 5, 8, 9, 10 and 12 are fixed.
  See `docs/ROLES_AND_CAMPUSES.md`. The Windows app now shows the name School Box Exam Server (from its next release).
- **Database:** migrations 014 and 015 are tested on PGlite, up and down, and rehearsed on the Neon copy `rehearse-014-015-20261223`, then **applied to production on 23 Dec** at the owner's request. Backup: Neon branch `pre-014-20261223`.
  Code from before the merge uses a function that 015 removed, so after a revert keep `GRADEPATH_SCHOOLS` unset.
- **Checked:** lint 211 files, build, 291 site tests, 87 School Box tests, colour contrast, and every school, student, parent and centre
  screen in a real browser (`scripts/e2e-institutions.mjs`), also at 375 px in dark theme.
- **Not checked:** the down files on Neon, speed under load, screen readers, building the Windows installer with its new shortcut name.
- **Exact next step:** owner signs in once on the live site. Then Phase 3a on `feat/phase-3-...`: programmes, courses, semesters.
- **Open:** full page loads of the live site sometimes stalled (over 9 s, no error) in a test browser on the owner's PC right after the merge: 2 of 4, while
  nextjs.org loaded 4 of 4 and all 56 scripts downloaded in about 1 s each with curl. Not known whether it began before the merge; the merge added 1 script and 25 KB of 994 KB.
- **Open:** calendar, announcements and rooms are shared by all campuses; terms are still First to Third (Phase 3a); section 8 of the audit.

## Earlier checkpoint: GradePath 2.0, Phase 1 audit (23 Dec 2026)
- **Branch:** `feat/phase-1-erp-audit`, cut from `feat/study-notes`. Documents only; no product code or database change.
- **Done:** audit, findings and phased plan in `docs/ERP_AUDIT_AND_PLAN.md`.
- **Checked:** lint 208 files, build, 276 site tests; School Box 86 of 87 (one test is timing-sensitive and passes alone; desktop window test not run).
- **Exact next step:** owner confirms the design in section 6. Then branch `feat/phase-2-foundation`: first stop "left" and "suspended" staff getting in (findings 1 and 5 together), then roles and campuses.
- **Open:** section 8 of the audit (prices, question reviewer, email key, backups, Vercel project for Super Admin).

## Earlier checkpoint: study notes, student app, school branding (23 Dec 2026)
- **Branch:** `feat/study-notes`, merged into `main` (`b9ab7f0`) at the owner's request on 23 Dec 2026 and live. To undo: revert that merge commit.
- **Released:** tag `school-box-v0.3.2` publishes the School Box and GradePath Student installers.
- **Done:** study notes, formulas and laws by topic, 22 more history stories, all in School Box too; the assistant searches the notes offline;
  GradePath Student (`school-box/student`); a school's own badge, name and colour. See `docs/STUDENT_APP_AND_BRANDING.md`.
- **Production database (23 Dec):** migrations 010 to 013 rehearsed on a copy, then applied, at the owner's request; both match the files. Backup: Neon branch `pre-010-20261223`. See `docs/MIGRATIONS_010_012.md`.
- **Database:** no migration. `server/devices.mjs` now also sends `brandingUntil` to linked boxes.
- **Checked:** lint (208 files), build, 276 site tests, 87 School Box tests (the desktop-window test was skipped); the student installer was built here and its self-check passed; notes, a full 180-question mock, joining a box and the school look tried in the running app. GitHub's Windows tests and installer build passed before the tag; the live pages were checked after the merge.
- **Exact next step:** owner signs in on two devices and checks practice sync. Then notes for the nine subjects without any, on a new branch from `main`.
- **Open:** no school plan is on sale, so no school can switch branding on yet (prices are the owner's); notes for nine subjects; teacher and historian review;
  the student app holds the same draft questions as School Box, so a school that sets exams from the built-in bank shares them with students who practise.

## Earlier checkpoint: Self-Practice Centre (23 Dec 2026)
- **Branch:** `feat/self-practice-centre`, pull request 30, merged into `main` (`16f9196`) at the owner's request on 23 Dec 2026 and live. To undo: revert that merge commit.
- **Done:** practice sets, timer, results, mistake notebook, bookmarks, performance, account sync, and an opt-in school and class leaderboard. See `docs/PRACTICE_CENTRE.md`.
- **Database:** migration 013 is written and tested on in-process Postgres (PGlite) only. Not applied to any Neon database.
- **Checked:** lint, 272 tests, build; the screens at 375 and 1280 px, light and dark, signed out and signed in, on a local server.
- **Exact next step:** (migrations 010 to 013 done 23 Dec.) Start new work on a new branch from `main`.
- **Open:** teacher review of the draft questions.

## Earlier checkpoint: public demo dashboards (22 Dec 2026)
- **Branch:** `feat/demo-dashboards`, cut from `feat/exam-speed-guide` @ `9aaff2e`. Not pushed, not merged.
- **Done:** `/demo/student` (University and Secondary) and `/demo/parent` (two children) open without signing in. One page, `demo.html`, with
  `demo.css`, `demo.js` and `demo-data.js`; dates move with today, and totals and CGPA use the real workspace functions. Not in School Box, not indexed by search engines.
  Home page links to both; menu has a "Schools and centres" group and icons for every page; clearer wording where accounts or AI are unavailable.
- **Demo only:** the live Parents page has no targets yet, and the live student overview has no "Do this next" panel.
- **Checked:** lint, site tests, build, page smoke test, screenshots at 360, 375 and 1280 px, light and dark.
- **Exact next step:** owner reviews the demos, then says whether to push. After that, bring the demo layout to the live Parents page.
- **Open:** whether to hide the GradePath Plus price card while subscriptions are closed (pricing copy, so owner decides).

## Earlier checkpoint: answer-faster guide, Government and CRS (22 Dec 2026)
- **Branch:** `feat/exam-speed-guide`, merged into `main` (`c23a98c`) at the owner's request on 22 Dec 2026, on top of 0.3.0. To undo: revert that merge commit.
- **Released:** School Box 0.3.1 (tag `school-box-v0.3.1`) is the latest on GitHub Releases: 0.3.0 plus the guide, the video and 2,528 bank questions. 0.2.3 was never released.
- **Done:** `school-box/public/guide.html` teaches the exam keys and a time plan; linked from sign-in and "Your exams"; key reminder under the exam buttons on computers.
  The guide shows `public/media/exam-keys.mp4` when that file exists and leaves the lesson out when it doesn't.
  Government batches 2-6 (380 in all) and CRS batches 2-6 (368 in all). Bank total 2,528 written, **0 approved, 0 published**.
- **Video:** in `school-box/public/media` (2:47, 3.5 MB, captions at the top); made in a cloud session (branch `feat/exam-keys-video`, merged here), not on the owner's PC (low memory, crashes). No screen recording, by the owner's instruction: still pictures plus voice.
- **Checked:** lint 0 failed, site tests 235/235, School Box non-browser tests 66/66, GitHub Windows installer build and release passed, build OK. School Box browser tests not run (memory); CI skips them too.
- **Exact next step:** Government batch 7 and CRS batch 7 (420 and 432 left to reach 800). Start them on a new branch from `main`.

## Earlier checkpoint: School Box 0.3.0 release (22 Dec 2026)
- **Branch:** `feat/school-box-0.3.0`, cut from `main` @ `f3491e7`. Only the version number and these notes. Tag: `school-box-v0.3.0`.
- **Done:** pull request 28 (Study room, assistant, `/download`) merged into `main` at the owner's request and live on the site.
- **Checked on 0.3.0:** lint 191 files, site 235, School Box 75 + startup 2 + desktop app 1, none skipped.
- **Exact next step:** confirm the release workflow published the installer, then merge this branch so `main` also says 0.3.0.
- **Open:** no OpenAI key on the site; school accounts are off in production, so the assistant can't use the GradePath link there yet.

## Earlier checkpoint: Study room, assistant and installer download (22 Dec 2026)
- **Branch:** `feat/school-box-complete` = `main` @ `a39681b` + `feat/school-box-results-corrections` + this work. Not pushed, not merged.
- **Done:** School Box serves GradePath's study tools offline in a Study room (see `docs/SCHOOL_BOX_STUDY_ROOM.md`), with a study assistant
  (school's own OpenAI key, or the GradePath link through `POST /api/device/tutor`, or library answers offline). It closes while any exam is open.
  The site has `/download`, linked to the newest GitHub release. Results by subject and corrections work in the redesigned staff page.
  The owner's account was made site admin in the production database (role only; no schema change).
- **Not in the box on purpose:** accounts, payments, parents, school, centre and exam-hall pages: they need the online service.
- **Exact next step:** owner's OK to push and open a pull request; merge; then bump `school-box/package.json` to **0.3.0** and push tag `school-box-v0.3.0`.
  The download page lists the new features only when the published version is 0.3.0 or later (`data-from` in `index.html`).
- **Open:** live AI needs an OpenAI key in Vercel or in School Box (costs money); no real AI call has been tested. Likely merge conflicts with
  `feat/exam-speed-guide` in `school-box/public/index.html` and `student.css`, and with `feat/school-box-0.2.2`.
- **Browser tests** need Playwright on `NODE_PATH`; without it they skip.

## Earlier checkpoint: the question bank in School Box (22 Dec 2026)
- **Branch:** `feat/school-box-question-bank`, cut from `main` @ `f523035`, pushed. Not merged.
- **Done:** School Box now carries all 1,910 syllabus questions (2,062 with the built-in ones, 20 subjects), at the owner's request.
  They keep the "draft" label; the staff page shows how many are not yet reviewed. The website still gets published questions only (0).
  App ids now start with `QB-`, because 21 bank ids matched older built-in questions and would have replaced them.
  A question dropped from the bank is retired on installed boxes: no new exam uses it, old exams keep it.
- **Checked:** a 180-question JAMB mock (English, Government, History, Literature) in a real browser; site tests 230/230, School Box 69 passed, 1 skipped.
- **Exact next step:** owner's OK to merge, then release School Box 0.2.1 (0.2.0 was released without these questions).

## Earlier checkpoint: question bank, set books and second English round (22 Dec 2026)
- **Branch:** `feat/jamb-question-bank`, pushed to GitHub. Pull request 22 was merged into `main` on 22 Dec 2026 (`6839cca`) at the owner's request, and Vercel deployed it. To undo: revert that merge commit. Start the next work on a new branch from `main`.
- **CI fix:** `school-box-windows.yml` and `school-box-release.yml` had two steps joined on one line (invalid YAML), so GitHub reported a failed run on every push. Split again; two outdated `admin-ui` tests fixed too.
- **Done:** 1,657 more questions, 1,910 in all, **0 approved, 0 published**. Use of English 298 (99 on *Wounds to Wings*, the full share; batch 4 is cloze and oral forms), Mathematics 129, Physics 139, Chemistry 122, Biology 123, Economics 60, Government 64, Commerce 60, Principles of Accounts 55, CRS 66, Geography 56, Agricultural Science 70, History 67, Islamic Studies 57, Computer Studies 58, Home Economics 62, Physical and Health Education 64, Art 53, Music 64,
  Literature in English 243 (*The Marriage of Anansewa* 67, *Antony and Cleopatra* 67, poems 49, literary terms and an unseen poem 60).
  The compiler now refuses a batch where the correct option is the longest one more than 40% of the time.
- **Sources:** *Wounds to Wings* read from the owner's scan (its copyright page names JAMB). Anansewa read from a 2013 stage script edited by
  D. Glikpoe, so a teacher should check it against the published play. Poems (batch 3) were written without the texts to hand: check them against the anthology.
- **Owner decision:** the set books and the reading text must appear in the bank.
- **Blocked until the texts are supplied:** *So the Path Does Not Die*, *Redemption Road*, *Path of Lucas*; the poems *New Tongue*,
  *Hearty Garlands*, *The Breast of the Sea*, *The Stone*; the Hausa, Igbo and Yoruba set texts.
- **Last checks:** lint 152 files, `npm test` 188/188, build 65 files and 17 pages.
- **Exact next step:** 20 of 25 subjects have a first batch. French, Arabic, Hausa, Igbo and Yoruba are still at 0 (they need fluent reviewers; the last three also need the set texts). Deepen Economics, Government, Commerce and Accounts, which are almost all medium difficulty.

## Checkpoint: JAMB 2027 question bank, foundation and first batches (22 Dec 2026)
- **Branch:** `feat/jamb-question-bank`, cut from `feat/upgrade-1-school-box` @ `1c83a54` (contains `main`). Not pushed.
- **Done:** `GradePath-Question-Bank/` (25-subject catalogue, syllabus records, 550 topics mapped to 800 per subject, reports),
  `scripts/qbank/` (syllabus, compile, report, review, pack), `qbank.js`. 253 questions written and passing the automatic checks:
  Use of English 54, Mathematics 50, Physics 49, Chemistry 49, Biology 51. **0 approved, 0 published.**
- **App:** published questions load per subject in the CBT and library, are cached offline and ship with School Box; combination
  check; 60/40/40/40 selection; notice when a subject is short; answer review with explanations after a mock.
- **Last checks:** lint 152 files, `npm test` 185/185, build 65 files and 17 pages. School Box 55 pass, 2 fail, 1 skipped: both failures are in
  `test/admin-ui.test.js`. The JAMB mock one also fails with the original `shared.js`; the Excel one is a Windows path bug in the test (`C:\\C:\\`).
- **Browser check:** 180-question mock, resume after refresh, review and library with questions temporarily published (undone); offline resume in Chromium.
- **Exact next step:** Use of English batch 2, following `reports/coverage-use-of-english.md`; then the reading text *Wounds to Wings*
  (scanned PDF, must be read as images). A teacher should review batch 1 early, before many more are written in the same style.
- **Not built:** admin dashboard and database storage (needs a production schema change, owner approval), course-specific
  combinations (needs JAMB brochure data), bookmarks, time per question, shuffling options per attempt.

## Checkpoint: Neon production hardening, DONE on branch (21 Dec 2026)
- **Branch:** `feat/neon-production-hardening` (pushed), with `main` merged in (Phase 4 PR #16 and Phase 6 PR #17).
- **Done:** migration 009 (gradepath_app role, least-privilege grants, restrictive role-aware RLS, indexes); stricter role
  check; transaction-local timeouts; TLS guard; Argon2id with scrypt upgrade; tests rls-security (11) + credentials (4);
  docs NEON_PRODUCTION_SETUP, PRODUCTION_DATABASE_SECURITY, PRODUCTION_VERIFICATION_REPORT, DATABASE_BACKUP_AND_RECOVERY,
  DATABASE_PERFORMANCE; TENANCY.md and STATUS.md updated.
- **Neon:** `staging` (br-polished-snow-bgq3b7m5) has migrations 1-9, seeded `stg-*` test schools (1,250 students, 37,500
  scores) and a staging-only grant (gradepath_app TO gradepath_owner, SET only) for testing. All RLS attack checks passed
  there as gradepath_app. Restore drill branch `restore-test-20261221` (deleted 24 Dec). 
- **Last checks:** lint 137 OK, npm test 168/168, build 62 files 17 pages.
- **Production rollout (owner approved, 21 Dec ~04:15 UTC):** backup branch `pre-009-20261221` (br-rapid-cake-bgpeaoug), then 004-009
  applied to `production` one transaction each; verified: migrations 1-9, 26 tables forced RLS, 85/39 policies, data unchanged.
- **21 Dec ~04:35 UTC:** owner set gradepath_app LOGIN + password and switched Vercel Production DATABASE_URL (pooled);
  production now sees the site connect as gradepath_app and a sign-in session was written. Neon branch protection refused (plan).
- **Verdict:** NO-GO for GRADEPATH_SCHOOLS=on until backups are extended (6 h history, no snapshots) and this branch is merged and deployed.
- **Handover:** `docs/HANDOFF.md` (for the partner taking over the remaining work).
- **Exact next step (owner):** merge this branch into `main` (PR) so Argon2id, the stricter role check, timeouts and the
  TLS guard deploy; then decide on Neon backups (paid plan) before `GRADEPATH_SCHOOLS=on`.


## Checkpoint: Stage C / SaaS Phase 6, parent and guardian portal (20 Dec 2026)
- **Branch:** `feat/saas-phase-6-parent-portal`, cut from `feat/saas-phase-4-academics` (merge Phase 4 first).
- **Done:** migration `008_guardians` (guardians, consented links, one-time invites, announcements, notifications,
  append-only access log; forced RLS with own-row policies). `server/guardians.mjs`; guardian routes
  (`/api/guardian/...`, `/api/notifications`) and school routes; publishing results notifies guardians. Parents page
  (`/parents`) and For schools sections in `parents-ui.js`. Email via the existing mailer; WhatsApp/SMS stubs.
  Docs: `docs/PHASE_6_PARENT_PORTAL.md`; security notes, test report, STATUS updated.
- **Note:** a parallel session ("Neon production hardening", branch `feat/neon-production-hardening`, cut from this one)
  now has the shared folder checked out; this branch was finished in a separate worktree. Its migration 009 tightens
  RLS further and depends on 008.
- **Exact next step:** owner opens the Phase 4 and Phase 6 PRs; then Stage D, Phase 7 academic intelligence.
- **Owner steps (not done):** migrations 004–008 on Neon, `gradepath_app` role, `GRADEPATH_SCHOOLS=on`.
- **Open:** ₦1,000/month student plan? Scheduled sender for pending notification emails.

## Checkpoint: Stage B / SaaS Phase 4, academic management (20 Dec 2026)
- **Branch:** `feat/saas-phase-4-academics`, cut from `origin/main` @ `5579c48` (Phases 2 and 3 merged as PRs #14, #15).
- **Done:** migration `007_academics` (assessment components, grading bands, scores, result locks with a trigger,
  report comments; forced RLS). `server/results-calc.mjs` (totals, grades, competition-ranked positions, statistics),
  `server/academics.mjs` (scheme, grades, score sheets, School Box marks into a CA, broadsheet, lock/publish, report
  cards, comments; subject-teacher / form-teacher / admin rules). Routes in `server.mjs`. Web: `academics-ui.js`
  (three sections on For schools, printable report card). CI fix from PR #14 already on main.
  Docs: `docs/PHASE_4_ACADEMICS.md`; security notes, test report, STATUS updated.
- **Last checks:** lint 131 files OK · `npm test` 146 pass · build 61 files, 16 pages. Manual flow in the browser pane on
  a local PGlite server (scheme, box import, typed edit, broadsheet, report card, publish/unlock).
- **Exact next step:** open the Phase 4 PR (owner), then Stage C, Phase 6 parent portal (parents linked to students,
  published report cards and results only).
- **Owner steps (not done):** migrations 004–007 on Neon, `gradepath_app` role, `GRADEPATH_SCHOOLS=on`.
- **Open:** ₦1,000/month student plan? Print layout of report cards not yet checked on paper.

## Checkpoint: SaaS Phase 2, school records core (20 Dec 2026)
- **Branch:** `feat/saas-phase-2-school-core`, cut from `feat/saas-phase-3-school-box-sync` (merge Phase 3 first).
- **Done:** Postgres migration `006_school_core` (sessions, terms with one current, classes, subjects, class subjects,
  students without accounts, enrolments, staff invites, `exam_results.student_id`; `(school_id, id)` foreign keys; forced
  RLS). `server/school-core.mjs`; table-driven `/api/schools/:id/...` routes, `/api/invites/accept`, `/api/device/roster`;
  gateway pattern. Web card sections: year and terms, classes and subjects, students (single and pasted list), staff and
  invite codes, teacher read-only view. School Box: `students.cloud_id` (drizzle 0004), `applyRoster`, roster pull in
  `cloud.js`, results carry the cloud student id, panel class-list line and **Print login cards**.
  Docs: `docs/PHASE_2_SCHOOL_CORE.md`; security notes, test report, STATUS updated.
- **Last checks:** lint 126 files OK · `npm test` 136 pass · build 60 files, 16 pages · School Box 53 pass, 5 skipped.
  Manual: whole records flow and teacher invite/join in the browser pane on a local PGlite server.
- **Exact next step:** Stage B, Phase 4 academic management: assessment structure (CA/exam weights per school), score
  entry by subject teachers per class and term, results computation and positions, report cards; School Box results
  feeding CA scores.
- **Owner steps (not done):** migrations 004–006 on Neon, `gradepath_app` role, `GRADEPATH_SCHOOLS=on`.
- **Open:** ₦1,000/month student plan? PRs for the Phase 3 and Phase 2 branches (needs GitHub sign-in or the owner).

## Checkpoint: Stage A / SaaS Phase 3, School Box sync (20 Dec 2026)
- **Branch:** `feat/saas-phase-3-school-box-sync` (cut from `origin/main` @ `cde54ff`, which has Phases 0–1 merged).
- **Brief:** "Master implementation prompt, Phases 3, 4, 6, 7 & 8", stages A–E in order. Stage A = Phase 3.
- **Done:** Postgres migration `005_school_devices` (devices, hashed credentials, sync batches, insert-only exam results,
  conflicts; forced RLS; only platform staff can change school status). `server/devices.mjs` (link codes, register,
  idempotent sync, revoke, results, history). School and device routes in `server.mjs`; gateway passes them and the
  `Authorization` header. Web card "Your school on GradePath" (`school-admin-ui.js`, on For schools). School Box:
  `src/cloud.js` (link, encrypted secret, batched upload, backoff, revoked/suspended handling), outbox columns
  (drizzle `0003_cloud_sync`), queue helpers in `exam-service.js`, controller `cloud`, IPC + preload, panel section.
  School features are off unless `GRADEPATH_SCHOOLS=on`. Docs: `docs/PHASE_3_SCHOOL_BOX_SYNC.md`,
  `docs/SECURITY_AND_PRIVACY.md`, `docs/INTEGRATION_TEST_REPORT.md`, STATUS.md section "School SaaS platform".
- **Last checks:** lint 124 files OK · `npm test` 131 pass · build 60 files, 16 pages · School Box `npm test` 52 pass,
  5 skipped. Manual: panel and web card checked in the browser pane; a real box DB linked to a local server and uploaded.
- **Exact next step:** Phase 2 core (needed by Stage B and box down-sync): academic sessions/terms, classes, subjects,
  student records without accounts, enrolment, staff invites; then box down-sync of students/classes; then Stage B
  (Phase 4 academics).
- **Owner steps (not done):** migrations 004+005 on Neon, `gradepath_app` role, then `GRADEPATH_SCHOOLS=on`.
- **Open:** ₦1,000/month student plan beside ₦1,000/week? PR for this branch (needs GitHub sign-in or the owner).

## Checkpoint: SaaS Phase 1 tenancy foundation (20 Dec 2026)
- **Branch:** `feat/saas-phase-1-tenancy` (cut from `feat/saas-phase-0-audit`; pushed).
- **Done:** Postgres migration `004_tenancy` (schools, school_memberships, append-only audit_log, row-level security on all
  three, narrow down script), Drizzle schema (`server/tenancy-schema.mjs`), tenancy service (`server/tenancy.mjs`:
  createSchool, schoolsFor, inSchool, asPlatform, audit), pg wiring (`server/tenancy-pg.mjs`), migration runner
  (`server/pg-migrations.mjs`, `npm run migrate:postgres [-- --dry-run]`, owner-run only). Draft question-bank migration
  un-numbered (`migrations/drafts/question_bank.*`). New deps: `drizzle-orm` (runtime), `@electric-sql/pglite` (dev, tests).
  Not wired into `server.mjs`: no user-visible change. Owner steps for production in `docs/TENANCY.md` (not done).
- **Tests:** `test/tenancy.test.mjs`, 13 tests on PGlite as a non-superuser role: runner, rollback, cross-school reads and
  writes blocked, audit append-only, role checks, platform access, refusal to run as a BYPASSRLS role.
- **Last checks:** lint 118 files OK · `npm test` 116 pass · build 59 files, 16 pages.
- **Roadmap doc:** section "11. School SaaS platform" added (pricing model, decisions, build order).
- **Exact next step:** Phase 2 (school management MVP): HTTP endpoints behind `inSchool`, staff invites, sessions/terms,
  classes, subjects, enrolment of students without accounts, super-admin school list. Decide how local dev runs school
  features (local Postgres or PGlite-backed dev mode).
- **Open:** confirm whether the ₦1,000/month student plan stays beside ₦1,000/week. All three branches pushed 20 Dec (`fix/school-box-native-sqlite`,
  `feat/saas-phase-0-audit`, `feat/saas-phase-1-tenancy`).

## Checkpoint: SaaS Phase 0 audit (20 Dec 2026)
- **Branch:** `feat/saas-phase-0-audit` (cut from `fix/school-box-native-sqlite` at `e2e70c1`; not pushed).
- **Done:** read-only audit for the "Master SaaS transformation" brief: `docs/SAAS_TRANSFORMATION_AUDIT.md`.
  No code, schema or pricing changed. Key findings: no tenancy on the web side; School Box outbox is never sent and every
  box uses `school-1`; two migration tracks with different numbering and no Postgres runner; free-tier quotas are
  browser-only; school pricing in the brief differs from the roadmap.
- **School Box installer (20 Dec, 21:27)** from `feat/neon-production-hardening` HEAD: `school-box/dist/GradePath School Box Setup 0.1.0.exe`
  (not committed). School Box tests 53 pass / 0 fail / 5 skipped; packaged native SQLite verified; admin.js has the JAMB choice UI.
- **School Box portable build** of `e2e70c1`: `school-box/dist/GradePath School Box 0.1.0.exe` (not committed), native SQLite
  verified with `--verify-native-sqlite`, question pack files present in app.asar.
- **Last checks:** lint 112 files OK · `npm test` 103 pass · build 59 files, 16 pages.
- **Owner decisions (20 Dec):** recorded in audit section 9 "Owner answers". Schools pay monthly (tiered); students in a
  subscribed school get access free; others pay ₦1,000/week (replaces ₦500, not yet applied; monthly plan to confirm).
  Vercel + Neon; Drizzle; school = data controller; tenancy first.
- **Exact next step:** Phase 1 (tenancy foundation:
  Postgres migration runner, `schools`, `school_memberships`, `audit_log`, RLS + isolation test) on `feat/saas-phase-1-tenancy`.
- **Open:** push `fix/school-box-native-sqlite` (commit `e2e70c1` is local only).

## Previous checkpoint (20 Dec 2026)
- **Branch:** `fix/school-box-native-sqlite` (tracks `origin/fix/school-box-native-sqlite`)
- **Done:** fixed two Windows setup bugs found in local testing.
  1. `npm start` / `node src/server.js` in `school-box` exited silently on Windows: the "run directly" check compared
     `file://` + a backslash path with `import.meta.url`. Now compares resolved file paths (same as root `server.mjs`).
  2. `npm ci` in `school-box` failed without Visual Studio + Windows SDK: npm ran `node-gyp rebuild` for better-sqlite3
     (it has a `binding.gyp`). `allowScripts` now denies that step, so the shipped N-API binary
     (`prebuilds/win32-x64.node`) is used in Node and Electron. If better-sqlite3 is upgraded, update its `allowScripts` key.
  New guard tests: `school-box/test/startup.test.js`.
- **Done (owner request, 20 Dec):** School Box works with no import, and JAMB students pick their own combination.
  1. Every box loads GradePath's question pack (`bank-content.js`, incl. the 106 JAMB-style questions) on start
     (`loadQuestionPack`, rows with `school_id` null; upserts, so reloading never duplicates). Importing is optional.
     Tests and `createServer()` start empty; the real box (`node src/server.js`, desktop controller) loads it.
  2. JAMB mock: all subjects with questions start ticked (Use of English locked on); untick any the school doesn't offer.
     If more than 4 are offered, each student picks 3 + Use of English on a "Choose your subjects" screen before the
     clock starts (`choiceFor`, `chosenSubjects`, `POST /api/session/start { subjects }`); the choice is fixed once started.
     Exactly 4 ticked = one fixed combination for everyone (old behaviour). Other templates unchanged.
  3. Exams table shows "JAMB mock" instead of `jamb`; empty bank shows a hint. Tests: `school-box/test/student-choice.test.js`.
  No schema change: the offered subjects live in `exams.subjects`, the student's choice in the session state.
- **Last checks:** `npm run lint` 112 files OK · `npm test` 103 pass · `npm run build` 59 files, 16 pages · School Box 47 pass / 0 fail / 5 skipped (Playwright/display e2e)
- **Manually tested in a browser (local test box):** staff sign-in, question + student CSV import, login cards, JAMB mock create/open,
  student keys + autosave + refresh resume, live room, pause/resume/+10 min, submit (score correct), results.
- **Exact next step:** remaining UI items from testing: clear the stale "Exam created as a draft" note, stop the Live room
  re-render (every 5 s) from swallowing clicks, and clear a staff member's wrong-PIN lock when their PIN is reset
  (`controller.resetAdminPin`). Then rebuild the portable app so the owner's box gets the question pack and student choice.
  Not yet tested by hand: Wi-Fi drop, wrong-PIN lockout, desktop window (QR, USB backup), .xlsx import.

## Earlier position
- **Branch:** `feat/history-and-languages` (from `feat/phase-3-school-box`; owner asked to expand Nigerian History and start languages)
- **Phase 3 branch:** `feat/phase-3-school-box` (local only; branched from `feat/phase-2-money-retention` @ `ba520c5`)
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
      DONE (17 Dec): question import from .xlsx/.csv in the approved format (Subject, Topic, Question, A-D(E), Answer letter,
      Explanation; optional Difficulty, Exam), labelled "Set by your school", all-or-nothing, template download on the
      staff page (`questionsFromTable`, `importQuestions`, `/api/staff/questions/import`; test/question-import.test.js).
      Word (.docx) import not done: ask owner whether teachers need it or can save Word tables as Excel.
      Original slice (d) scope: staff login + roles, admin API (create exam from templates, open/pause/extend, live invigilator view,
      reset login, results), bulk student import from Excel with printable login cards.
   e. DONE (17 Dec): desktop app. node:sqlite adapter instead of better-sqlite3 (no native module); `src/controller.js`
      (start/stop, LAN address, health, first admin, backups every 10 min), `desktop/` (Electron main, preload, control
      panel with QR), portable Windows zip builds here; NSIS installer is built by `.github/workflows/school-box-windows.yml`
      on a Windows runner (Wine crashes in this container). Guide: `school-box/SCHOOL_BOX_SETUP.md`. Packaged app verified
      end to end (Linux build of the same package). Not done: code signing, auto-update, USB question packs, licence.
      Original (e) scope: Electron shell (admin window: start/stop, LAN address + QR, backup) and electron-builder NSIS; SCHOOL_BOX_SETUP.md.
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

## History and languages (17 Dec 2026, owner request) — DONE on `feat/history-and-languages`
- `history-study.js`: study notes for the 12 original stories (background, timeline, key people, causes,
  consequences, key terms, 3 exam-style essay questions each).
- `history-extra.js`: 8 new stories with notes (Hausa city-states, Aro, Delta city-states/Jaja, Crowther and missions,
  nationalism, Abeokuta women's revolt, First Republic/1966 coups, oil and Ogoni). All DRAFT, cited sources only.
- `languages-content.js`: Hausa, Igbo, Yorùbá starter courses (greetings, numbers, family, phrases), status "draft",
  self-test mode. Not "open" until native-speaker review (test enforces).
- Stories sort by era then start year. Tests in `test/learn.test.mjs`.
- NEXT after this: back to Phase 3 question import (bank.js "school" source kind already added on this branch).

## Launch readiness (owner chose 17 Dec) — branch `feat/launch-readiness` (from feat/site-redesign)
1. [~] Hosting check (BLOCKED: the connected Vercel account is not in team favour12; owner to check, see checklist): Vercel project + env var NAMES (read-only), Neon connection, end-to-end status
2. [x] Security review (innerHTML all escaped; per-account login limit added; HSTS; School Box sign-ins expire after 12 h) of accounts, payments, APIs; fix findings
3. [ ] Error monitoring without a paid service (client errors -> server logs)
4. [ ] Backups: what Neon gives + export/restore procedure
5. [ ] Privacy policy + terms drafts (NDPA 2023, under-18 users, subscriptions); flagged for a lawyer
6. [ ] LAUNCH_CHECKLIST.md: what's ready, what the owner must do

## Owner request (17 Dec, screenshots) — DONE on branch `feat/site-redesign` (from feat/history-and-languages)
Checks: `npm run lint`, `npm test` (97), `npm run build`, `npm run smoke` (every page in Chromium), School Box `npm test`.
Order chosen by Claude (owner said "your choice"):
1. [x] Fix phone layout of the landing "example week" calendar (columns squash text)
2. [x] Redesign Account page (more aesthetic)
3. [x] Redesign AI Study Pal mascot: interactive, "alive"
4. [x] Nigerian History: more detail, diagrams/images (own SVG maps/diagrams, no copied images),
       new peoples: Isoko, Urhobo, Ogoni, Ikwerre (+ more)
5. [x] Formula library: many more formulas
6. [x] Final Year Projects: many more ideas
7. [x] Coding Lab -> "AI product testing lab" (testing products built with AI)
8. [x] Split into real pages: each tool its own URL (/history, /formulas, ...) + short homepage

## Owner decisions (17 Dec 2026)
- Source of 500+ JAMB questions: **not decided**. Keep building with labelled samples; School Box accepts the school's own questions.
- Production hosting: **Vercel + Neon** (verify end to end during launch readiness).
- Paystack: **no account yet**. Stay in TEST mode; list what Paystack will ask for.
- Next work: **all three**, in this order: (1) finish School Box, (2) launch readiness (privacy/terms drafts, error
  monitoring, backups, hosting check, security review), (3) Phase 4 (WAEC/NECO track).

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

- 17 Dec: FIXED a regression from commit 8be153f (History study notes): replacing renderLanguages also deleted the
  Formula library's `const E` / `const formula` lines, so the Formula page was empty and threw an error. It was in the
  zips sent on 17 Dec. New guard: `npm run smoke` (scripts/smoke-pages.cjs) opens every page and fails on errors.

## Resets / reverts
- None so far.

## Fixes after the fact
- Phase 1 new files were missing from the local Node server's `staticFiles` list (`server.mjs`), so `npm start` 404'd them.
  Fixed on `feat/phase-1-exam-core`; `test/assets.test.mjs` now checks build, service worker and server lists against `index.html`.

## 2026-12-20: School Box packaging fix + JAMB-style originals (branch fix/school-box-native-sqlite)
- Done: School Box packaging fixed on top of Codex's branch (postinstall in scripts, npmRebuild false,
  shared/ CommonJS fix, extended self-check). Built portable .exe; packaged self-check passes on Linux.
- Done: bank-jamb.js: owner's 15 chemistry items (verbatim) + 91 new originals for Mathematics, Physics,
  Principles of Accounts, Islamic Studies, PHE, Music, Literature, Biology, Economics, Use of English.
  All "GradePath original", draft until a teacher reviews them; options shuffled per item.
- Not done: Yoruba and Igbo (need a native-speaker writer), more items per topic, CRS/Government/Geography (no syllabus given).
- Uploaded past-question PDFs were NOT imported (licence unknown; content rule: originals only).
- Next: teacher review of the new items; launch-readiness items (error logging, backups, privacy/terms, checklist).

## 2026-12-20: Admin PIN recovery + error logging (branch feat/admin-recovery-error-logging)
- Done: School Box "Forgot an admin PIN?" in the desktop window only (server PC). New 8-digit PIN shown once,
  old PIN rejected, that admin signed out everywhere, action written to the change log. Not reachable over the LAN.
- Done: errors.js reports uncaught browser errors to POST /api/client-error (5 per page, deduped, offline-safe);
  server/errors.mjs redacts emails, long numbers and secrets and logs one JSON line. Server 500s now log
  method, path, error type and source frame. No paid service; read them in the host's log viewer (Vercel → Logs).
- Next: backup/restore guide, privacy policy + terms drafts, LAUNCH_CHECKLIST.md.
- Done: School Box automatic updates (electron-updater + GitHub Releases). Installed (NSIS) copies check every
  6 hours when online, download quietly, and install only when the owner clicks and the exam server is stopped.
  Portable .exe cannot self-update. Release: bump school-box/package.json version, push tag school-box-vX.Y.Z;
  .github/workflows/school-box-release.yml builds and publishes the installer.
- Open: owner reports staff login refusing a correct PIN; not reproduced here (login works in a browser test).
  Most likely the 10-minute lockout after 8 wrong PINs. Waiting for the exact message.

## 2026-12-22: Phase 7 academic intelligence (branch feat/phase-7-academic-intelligence)
- Done: `GET /api/schools/:id/insights` (owner/admin or the class's form teacher) and a "Class insights" section on the
  For schools page. No schema change. 172 tests, lint and build pass on Node 24. Screen checked with sample data only,
  not against a real database.
- Defaults to confirm with the owner (`RULES` in `server/intelligence-calc.mjs`): weak topic under 50% with 10+ answers;
  at risk under a 40 average or down 10+ points since the last term.
- Next: owner review, try it on a test database, then Phase 8 (platform admin).

## 2026-12-22: Phase 8 platform admin (branch feat/phase-8-platform-admin, on top of Phase 7)
- Done: `GET /api/platform/schools` and `POST /api/platform/schools/:id/status` (users.role = 'admin' only), shown as a
  card on the For schools page. Suspending needs a reason, is written to the audit log and deletes nothing. No schema change.
- Admins are still made in the database (`users.role = 'admin'`); there is no screen for it.
- Next: merge after the Phase 7 pull request; try both on a test database.

## 2026-12-22: Complete upgrade (branch feat/upgrade-1-school-box)
- Done: Neon audit (NO-GO), School Box redesign, themes and copied-PIN fix, school management, CBT centres, plans for schools,
  organisations and centres, student and parent portals. Migrations 010-012 added, **not applied to any Neon branch**.
- Checked: lint, 216 tests, School Box 68, build, 21-page smoke, browser test of every role. Details: `docs/CLAUDE_EXECUTION_TRACKER.md`.
- Not pushed, merged or deployed. No production setting or data was changed.
- Next: 1) owner reviews the branch; 2) rehearse migrations on `upgrade-verify-20261222` (`docs/MIGRATIONS_010_012.md`);
  3) close the NO-GO items; 4) try billing with Paystack test keys; 5) theory marking.
- Questions for the owner: school, organisation and centre prices and limits; daily snapshots (may cost money); how long to keep
  applicant and candidate details; who sets up the daily reminder job.

- 22 Dec, later: merged `main` (JAMB question bank) into this branch and pushed it for review. Lint, 229 tests, School Box 68, build,
  smoke and browser test pass on the combined code. Next: owner reviews the pull request.

## 2026-12-22: School Box 0.2.0 (branch feat/school-box-0.2.0)
- First published release. The upgrade branch is merged (PR 23) and live; school features stay off.
- Update message no longer blames the internet when there is no release. Releases use the tag `school-box-vX.Y.Z`.
- To release again: raise `version` in `school-box/package.json` and the lock file, merge, then push the matching tag.

## 2026-12-22: New logo (branch feat/brand-logo)
- School Box 0.2.0 is published as a GitHub release.
- Done: new logo in the web app, School Box, browser tab, phone icons, program icon and startup screen. Guide: `docs/BRAND.md`.
- Checked: lint, 231 tests, School Box 68, build, 21-page smoke, browser test, a local Windows package.
- Pull request 25. Owner approved merging it and publishing School Box 0.2.1 (tag `school-box-v0.2.1` on main after the merge).

## 2026-12-22: School Box 0.2.2 (branch feat/school-box-0.2.2)
- Pull request 25 (logo) is merged. School Box 0.2.1 was released from the question bank merge just before it, so it has no logo.
- 0.2.2 is main plus the version number: question bank, logo and the draft-first release workflow.
- Next: owner OK, merge, then push the tag `school-box-v0.2.2` on main.
