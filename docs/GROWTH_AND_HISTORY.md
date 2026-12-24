# Growth figures, and what a value was before

Built on `feat/phase-14-growth-and-history`. No database change: both use records already kept.

## Growth (Super Admin, Super Admin level only)

- Twelve months of new accounts, people who used GradePath, and schools that used it, as charts and as a table with new schools and new students.
- Who came back: of the people who joined in a month, how many used GradePath one, two and three months later.
- Open schools where nobody has done anything for 30 days. A school's own page also shows when it was last used.
- **What counts as use:** a practice test started or finished, a Study Pal question answered, or an action a school, centre or group log records. GradePath staff's own work in Super Admin isn't counted.
- **What isn't seen:** reading notes, the CGPA page and work kept only on a phone, parents and students who only look, JAMB mocks and handed-in work. The real number is higher.
- Deleted accounts aren't counted, so past months can go down. Months follow Nigerian time.
- Speed: about 2.5 s here with 20,000 people, 200,000 log entries and 100,000 practice tests, on a busy PC. Not measured on Neon.

## What a value was before (both activity logs)

- **School Box:** school details, campuses, departments, own roles, classes, class subjects and teachers, students, staff records, the current term, assessments, grades, approval steps, term names and awards, programmes, courses,
  lecturers, course registration dates, badge and menu, calendar, vendors, budgets, ledger accounts, the admissions form and JAMB mocks.
- **Marks:** each mark that was changed or cleared, with its old and new value, for classes, courses and marks brought in from School Box. A first entry isn't a change. One save lists up to 200; the total is always shown.
- **Super Admin:** settings, Study Pal allowances, plans, a plan's modules, a school's modules, ticket status and priority, staff levels.

### Who sees what

- The log can't be edited or erased, so personal details (a student's name, gender and birth date; staff names, phones and qualifications; vendor contacts) are recorded as changed, without the values.
- Old and new marks also need "See results for any class" for the whole school. Someone who may only read the log sees how many marks changed.
- **Super Admin never gets a school's values**, only the name of what was changed. The server removes them.
- Pay stays out of the log, as before.

### Limits

- Entries made before this release have no old values, unless they already kept them.
- An Excel or CSV import still logs only how many records changed, not each value.
- CBT centres and groups of schools don't record old values yet.
- The database lets anyone with "See the activity log" read an entry's stored detail. The app removes the marks before sending it, and nobody reaches the database except through the app.

## Checks

`test/history.test.mjs` (9 tests), `scripts/e2e-super-admin.mjs` (charts by keyboard, the table, a 360 px phone), `scripts/e2e-approvals.mjs` (a changed mark in the log).
