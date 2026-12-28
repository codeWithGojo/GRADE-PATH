# Academic intelligence: inventory and plan (phase 47)

Branch `feat/phase-47-academic-intelligence`. Baseline before any change: 501 tests, all passing.

## What was already there

| Area | Existing | Used here |
|---|---|---|
| Accounts, profiles, workspace backup | `server.mjs`, `core.js`, `online.js` | Unchanged. New study data joins the same workspace backup. |
| JAMB 2027 curriculum | `GradePath-Question-Bank/topics/` (25 subjects) | The only topic list. Nothing here copies it. |
| Question bank | 154 questions in the app; 7,045 written in the bank, none approved | The app still shows only built-in and published questions. |
| JAMB CBT | `cbt.js`, `cbt-ui.js`: full mock and quick practice | Challenge Mode is a third kind of session in the same engine. |
| Self-Practice Centre | `practice-centre-*.js`, `server/practice.mjs` | Unchanged. Its answers feed the adaptive advice. |
| Study notes | `notes/*.txt`, `scripts/notes.mjs`, `notes-ui.js` (16 JAMB subjects) | Same format and screen, with new kinds of line and course notes. |
| Courses | `university-ui.js`: courses the student types in | Unchanged. The roadmap reads and adds to the same list. |
| Past questions | `frequency.js`, `library-ui.js` | Extended with formats, changes over the years and lecturer evidence. |
| AI tutor | `server/tutor-core.mjs`, `server/ai.mjs` | Two new modes, same key, quota, limits and records. |
| Calculators | `learn-core.js`, `formulas-more.js` | Reused by the problem solver. |
| Search | `finder.js` (Ctrl+K) | The only search. It gains ranking, spelling tolerance, filters and history. |

## Needs improvement

Question levels stopped at three. The mock did not record time for each question. Notes had no bookmarks, history, worked
examples or download. Search needed exact spelling and knew only pages and JAMB note topics.

## New

Course roadmaps from an official source, course notes, a diagram maker, a problem solver, interactive illustrations, one
saved library, a student's own record of past university questions, and a list of official funding and career sites.

## Database changes

None. New study data is part of the workspace backup that is already stored for each student. Reports about questions use
the support tickets that already exist.

## Services

No new paid service. The two AI modes use the tutor's existing OpenAI connection, which is off in production because no key
is set there. Everything else works without it.

## Risks

- An older installed app does not know the new `saved` part of the workspace and would send a backup without it. The server
  keeps the stored part when that happens.
- Questions in the bank stay off the public site until a named teacher approves them, so the top levels are thin there.
- Course structures are official national minimums. A university adds about 30% of its own, which is not in the source.

## Sources for course structures

- National Universities Commission, *Core Curriculum and Minimum Academic Standards: Computing* (2023),
  <https://www.nuc.edu.ng/wp-content/uploads/2026/03/Computing-CCMAS-2023-FINAL.pdf>. Codes, titles, units and hours for
  seven programmes. It does not state semesters or prerequisites, so the app says so. Every level's units are tested
  against the total printed in the document.
- University of Ibadan, Department of Computer Science,
  <https://computing.ui.edu.ng/computer-science-and-artificial-intelligence-courses>. Semesters are printed there. Some
  of its printed totals do not match its own rows; the app shows a note at those levels.

Only facts were taken (codes, titles, units, hours, semesters). Course descriptions are GradePath's own words.

## Order of work

1. Levels, adaptive advice, Challenge Mode, quality checks and reports.
2. Notes and roadmaps.
3. Diagrams, solver, illustrations.
4. Past-question intelligence and search.
5. Links between them, then lint, tests, build and a browser check.
