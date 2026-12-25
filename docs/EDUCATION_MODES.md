# Education modes

A student uses GradePath in one of two modes, University or Secondary school. The mode decides the dashboard, the menu, the words and the
tools. It is chosen in Settings, and the menu names the mode in use with a Change button.

## What each mode shows

| | University | Secondary school |
|---|---|---|
| Own pages | My courses, Grades and targets, Final Year Projects | School results, Exam preparation |
| Menu only in this mode | – | JAMB CBT mock, Question library, Study notes (their addresses open in either mode) |
| Dashboard | Semester card, CGPA, course strengths | Term average, exam countdown, exam tools |
| Practice | Own and coding questions, by course, 5 to 40 at a time | The same, plus WAEC, NECO and JAMB sets and the Practice Centre |
| My institution / My school | One page (`#myschool`); it needs School Box and is optional | The same page |

My courses (`university-ui.js`) keeps semesters, registered courses and credit units, a timetable, assignments, carryovers, progress and the
student's own institution details. None of it needs an institution on School Box.

## How records stay apart

- The workspace (`core.js`) is version 4. The open mode's Study Room lists (`LISTS`) are at the top level, and the other mode's wait in
  `state.spaces`. `enterMode` swaps them. Results were always separate: `semesters` and `schoolTerms`.
- An older workspace is sorted once, when it is read. A record goes to the mode its course or exam belongs to; one with no clue stays in the
  mode that was open. Nothing is dropped.
- A page left open from before version 4 can still save. The browser keeps a safety copy (`gradepath-modes`), and the server merges with the
  saved copy (`keepFromOlder`).
- Sync compares both modes before it takes an account copy, and never changes the mode of the device it runs on.
- The account's `study_profile` holds the mode, and a school and course for each mode under `paths`. A device with no work on it follows the
  account's mode.

No database change is needed: both are JSON in columns that already exist.

## Not included

- Official university past questions. Students practise with their own questions.
- Lecture files. Course materials are links and titles in the Study Room.
- Course registration here is the student's own record. It isn't sent to an institution.
- A "five-phase university roadmap" is mentioned in the brief for this work, but no such document is in this repository.

## Checks

`test/education-mode.test.mjs` (records, migration, older pages, the server) and `scripts/e2e-modes.mjs` (both modes on a phone and a PC,
switching, reloads, failed saves, two devices). `VIEW=phone` or `VIEW=pc` runs one size,
and `VIEW=account` only the account checks.
