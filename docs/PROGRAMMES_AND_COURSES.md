# Programmes, courses and CGPA (Phase 3a)

For universities, polytechnics, colleges of education, and any school that teaches by course. Classes, subjects and report cards are
unchanged and still serve primary and secondary schools.

## Where it is

| Who | Where | What |
|---|---|---|
| Owner, principal, vice principal, administrator | For schools: Programmes, Courses | Programmes, levels, courses, units, starting courses each term, publishing |
| Registrar | Same tabs | Put students on programmes, register them, set registration dates |
| Lecturer | Courses | Marks for their own courses only |
| Student | My school: Courses | Choose courses while registration is open; published results, GPA, CGPA |
| Parent | Parents: Courses and CGPA | The same results, read only |
| Owner, or whoever sets the grades | School setup | Names of terms, title of the head, repeat rule, award classes |

The module is on by default for universities, polytechnics and colleges of education, and off for everyone else. A school can switch it either way.

## Rules

- **CGPA** is grade points times units, divided by units, over published results only. The school chooses what a repeated course counts: every
  attempt (default), the latest, or the best.
- **Publishing copies** the mark, grade, points and units into the result. Changing the grading scale or a course's units later doesn't change it.
  Reopening a course withdraws its results until they are published again.
- **A student without marks** stops publishing until the publisher agrees to give 0.
- **Unit limits** belong to the programme. The most units is enforced for everyone; the least is a warning.
- **A course from an earlier level** that hasn't been passed is offered again. A course already passed isn't.
- **Default grades and award classes** follow common Nigerian practice: a 5-point scale, or 4 points for polytechnics. Each school must check them against its own handbook.

The database enforces who may do what as well as the server (row security on all ten tables, and guards that freeze published marks).

## Migration 016

Tested on PGlite, up and down. Rehearsed on Neon (`docs/MIGRATIONS_016_019.md`). **In production since 24 Dec 2026.** It must be in before deploying this code: terms and modules
now read from functions it creates. It also fixes an older fault: someone who had entered marks that were later locked, or recorded a payment
later reversed, couldn't delete their account. Rolling back deletes all programme and course records.

## Tests

- `test/programmes.test.mjs`: a university, a polytechnic and a primary school set up from nothing; permissions, other schools, raw SQL, CGPA, carry-overs, published results staying fixed.
- `scripts/e2e-university.mjs`: the same screens in a real browser, down to 360 px.

## Known limits

- One person with the publish permission can enter and publish marks, unless the school sets approval steps (`docs/RESULTS_APPROVAL.md`).
- A role limited to a faculty doesn't cover the departments inside it. Give the role for each department.
- Only term names and the head's title can be renamed. Other words come in Phase 3e.
- No prerequisites, no import of past results, and no official transcript number or seal: the printed record is unofficial.
- The timetable still works by class, not by course.
