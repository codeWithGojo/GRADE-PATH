# Phase 4: academic management (Stage B)

Branch `feat/saas-phase-4-academics`. Builds on Phase 2 (terms, classes, subjects, students, enrolments) and Phase 3
(School Box results in the cloud). Off in production until the owner steps at the end are done.

## What a school can do

1. **Set how subjects are marked** (owner/admin): assessments such as 1st CA 20, 2nd CA 20, Exam 60. They must add up to
   100. Removing one archives it: its marks stay but stop counting. A maximum can't be lowered below a mark already entered.
2. **Set grades** (owner/admin), or keep GradePath's WAEC-style default (A1 from 75 … F9 from 0). Grades need a band starting at 0.
3. **Enter scores** per class, subject and term. The subject's teacher (as set under Classes and subjects) and admins can
   type scores; the class's form teacher can view them. Scores are checked against each assessment's maximum, to 2 decimal
   places, and only for students enrolled in that class that session. A save is all-or-nothing.
4. **Bring in School Box marks**: pick a School Box exam taken by the class, optionally one subject section of the paper,
   and the assessment it counts towards. Each student's latest result is scaled to the assessment's maximum
   (correct ÷ questions × maximum). Hand-typed marks are kept unless "replace" is ticked. Only results the box linked to a
   GradePath student record (Phase 2 roster) are used.
5. **See the class broadsheet** (form teacher, admins): every subject's total and grade per student, subjects taken, total,
   average and position; class average per subject.
6. **Lock or publish** a class's results for a term (admins). Locked or published results can't change, enforced by the
   app and by a Postgres trigger. Unlocking reopens them.
7. **Report cards** (form teacher, admins): per subject the assessment marks, total, grade, position, class average,
   highest, lowest and remark; overall average and position "nth of N"; attendance; form teacher's comment (form teacher or
   admin) and principal's comment (admins only). Print from the page; drafts are labelled until results are published.

## Calculation rules (`server/results-calc.mjs`)

- Subject total = sum of the active assessments' marks; a missing mark counts as 0 once any mark for that subject exists.
- A subject counts for a student once any of its marks is entered. Average = total ÷ subjects counted.
- Positions use competition ranking: equal values share a position and the next skips (1st, 1st, 3rd). Students with no
  marks get no position. Subject positions rank students who took that subject.
- Values are rounded to 2 decimal places.

## Data (`migrations/postgres/007_academics.*`, additive)

`assessment_components`, `grading_bands`, `scores` (one row per term, subject, student and assessment; `source` manual or
box with the box result id), `result_locks`, `report_comments`. Every reference to a term, class, subject, student or
assessment is a `(school_id, id)` foreign key, so a row can't point into another school. Forced row-level security on all
five tables. Trigger `guard_locked_scores` refuses inserts, updates and deletes for a locked or published class and term.

## API (`/api/schools/:id/...`, signed-in staff, checked in Postgres)

| Route | Who |
|---|---|
| `GET assessment` · `POST assessment` · `POST grading` | staff read · admins write |
| `GET my-sheets` | each staff member's class/subject sheets |
| `GET scores?classId&subjectId[&termId]` · `POST scores` | subject teacher, form teacher (read), admins |
| `GET box-exams?classId` · `POST box-exams` | subject teacher, admins |
| `GET broadsheet?classId[&termId]` | form teacher, admins |
| `POST result-locks` `{classId, status: locked\|published\|open}` | admins |
| `GET report-cards/:studentId` · `POST report-cards/:studentId` | form teacher, admins (principal's comment: admins) |

Without `termId` the current term is used. Web page: `academics-ui.js` (sections "Assessment and grading", "Score entry",
"Results and report cards" on For schools).

## Not in this phase

Parents seeing published report cards (Phase 6), cumulative/annual results across terms, PDF export and bulk printing of a
whole class, affective/psychomotor ratings, next-term fees and resumption date on the card, school logo.

## Owner steps before it works in production

Back up Neon, apply migrations 004–007 (`npm run migrate:postgres -- --dry-run` first), point `DATABASE_URL` at the
`gradepath_app` role, set `GRADEPATH_SCHOOLS=on`. See `docs/TENANCY.md` and `docs/PHASE_3_SCHOOL_BOX_SYNC.md`.
