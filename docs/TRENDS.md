# Trends, and fees by programme

Live since 24 Dec 2026 (`main` = `108931a`), hidden until school accounts are on. No database change: every figure comes from records the school already keeps.

## The Trends page (School Box online, under Home)

- Up to 12 terms, ending at the current one: attendance, average mark, and fees billed, paid, outstanding and collected. Students are counted by school year.
- The figures at the top compare a term with **the same term a year earlier**, because a third term isn't like a first.
- Charts, a table with every number, and a CSV download. One campus at a time where a person covers several.
- **Fees by programme**, for any of those terms, where the school uses programmes. School fees shows the same split for the current term.

## How figures are worked out

- **Attendance:** present and late, out of every mark in the registers.
- **Average mark:** published results only. Each student's average first, then the average of those. Published course results count the same way.
  A subject counts when the student has every assessment that class used, and those add up to 100, so old terms stay right after a school changes its assessments.
- **Fees:** invoices that weren't cancelled. Reversed payments and approved refunds are taken off.
- **Programme:** the one the student was on when the invoice was sent. If they joined one later, that one. "No programme" is everyone else.
- **Students this year:** in a class that year, or registered for a course in it.

## Who sees what

| Part | Permission |
| --- | --- |
| Students and attendance | See student records |
| Average mark | See results for any class |
| Fees | See finance reports |

Each part stays inside the campuses the person was given it for. Someone limited to one department sees only the results of its classes and courses. Attendance and fees disappear when the school switches them off.

## Limits

- A student who left during a year still counts in that year.
- If the maximum of an assessment is changed in place, older classes may no longer add up to 100. They are left out, and the page says how many.
- No trends by class or subject here; Class insights has the trend for one class.
- Speed: 4.3 s here for a made-up school with 2,000 students, 10 subjects and 6 terms. A full 12 terms wasn't measured, nor was Neon.

## Checks

`test/trends.test.mjs` (6 tests), `scripts/e2e-trends.mjs` (charts by keyboard, download, one campus, bursar, teacher, 360 px phone).

## Live sites after the merge (24 Dec 2026)

- Both Vercel deployments succeeded. Super Admin's three files and 94 of 95 student-site files match the build; the other is `sw.js`, which differs only in its cache name.
- Trends and the fee report refuse a signed-out visitor. Eight pages open and fit a 360 px phone, with no page errors.
- The fees-by-programme query and the first part of the averages query ran on the production database, read only, as the app's own login, without a school chosen. They work there but returned no rows.
- Not checked: the Trends page while signed in on the live site, because school accounts are off.
