# JAMB preparation run by a school (Phase 5)

A school enrols its UTME candidates, sets mocks on a schedule and compares classes. A student's own JAMB practice (Exam prep, the
JAMB CBT page, the Self-Practice Centre) is unchanged, needs no school and no plan, and is **never shown to the school**.

## How it works
1. **Enrol.** On JAMB in School Box online (`/school`), pick a class, tick students, choose their three subjects. Use of English is added for everyone. The rules for
   valid subjects are the same as the student site's (`QB.checkCombination`). An exam year and an optional target go with each candidate.
2. **Schedule.** A mock has a name, an opening time and a last time to start (up to 14 days), for every candidate, one campus or one class. Everyone gets 120 minutes from when
   they start. Candidates with a login get a notice.
3. **Sit.** Students open My school, then JAMB. Answers are saved as they go and survive a refresh, another device or a lost connection.
4. **Results.** Each subject is out of 100 and the total out of 400, as in JAMB. Answers and explanations open once nobody can still be writing.
5. **Compare.** Averages by class and subject, topics to teach again (at least 10 answers, under 60% right), who hasn't sat it. Mocks from School Box computers
   appear beside online ones.

## Who can do what
| Person | Can |
|---|---|
| Owner, principal, administrator, vice principal | Enrol, schedule, change, cancel, see results (`jamb.manage`), within their campus |
| Anyone who sees results (`results.view`) | See candidates and results for their campus |
| Form teacher, subject teacher | See candidates and results of their own class |
| Student | Their own mocks and scores |
| Linked parent | Their child's mocks and scores |

The server and the database (migration 022, row security) both check this. A paper can be read only by whoever runs the mock, and by a student once it's open to them.
Scores are worked out on the server from the server's clock. A mock that was handed in can't be changed, and the browser never gets the answers while anyone may still be writing.

## Limits to tell schools about
- **Online mocks are shorter than JAMB for now.** The website has 21 Use of English questions, and 15 to 25 in each of Mathematics, Physics, Chemistry and
  Biology, out of 60 and 40. It has none for the other subjects, so candidates taking those can't sit a mock online yet. The page says so. Publishing questions approved by a teacher fixes it without a code change.
- They are GradePath practice questions, never described as official past papers.
- The same questions are in the student site's practice, so an online mock is for preparation. A supervised mock belongs on School Box computers.
- JAMB isn't a module, on purpose: no plan can switch it off. A school can leave it out of its menu.

## Code
`migrations/postgres/022_jamb_preparation`, `server/jamb.mjs`, `server/question-pool.mjs`, `jamb-ui.js` (staff), `student-ui.js` (student and parent), `exam-screen.js` (the
screen for writing, shared with CBT centres). Tests: `test/jamb.test.mjs`, `scripts/e2e-jamb.mjs`.
