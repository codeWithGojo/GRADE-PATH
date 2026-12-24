# Import and export

School Box online, **School > Import and export**. Code: `sheets.js` (reads and writes the files, in the browser), `import-ui.js` (the page), `server/bulk.mjs` (every rule), migration 027.

## Importing

1. Choose Students or Staff, and download the Excel or CSV template if you want one. Your own file works too: headings are matched loosely ("Reg no", "Name", "DOB").
2. Choose the file, or paste rows, and press **Check the list**. Nothing is saved yet. Each row shows as New, Changes (from and to), No change, Left alone, or Problem with the reason.
3. If any row has a problem, nothing can be saved. **Download the problems** lists them by row number.
4. **Save** writes everything or nothing. If the school's records changed since the check, it refuses and asks for a new check.

- **Students** (up to 2,000 rows): admission no, full name, class, gender, date of birth, campus. A repeated number is a problem; the same name and birthday under another number is a warning.
- **Staff** (up to 500 rows): email, full name, staff no, job title, phone, qualification, start date, role, campus, department. New people get an invite code, shown once and downloadable. Their record fills in when they join.
  School-wide administrators are still invited one at a time.
- People already here are left alone unless "Also change…" is ticked. A blank cell never removes anything, and nothing is deleted.
- Dates may be 25/03/2011, 25 March 2011 or an Excel date. The day comes first.

## Downloading

Students, parents, staff, classes and subjects, scores, course scores, attendance, invoices, payments and applications, in Excel or CSV, or all of them in one Excel file. Scores, attendance and money are for one term at a time.
A person gets only what their role and campus let them see on the page itself, and only for features the school uses. Students and staff files can be edited and imported again.

## Safety

- An import can do no more than the person could do one record at a time: the same permissions, campuses, plan limits and row rules apply.
- An invited person can save only the record their school wrote, for themselves, with the code they hold. The database checks it.
- Invites hold phone numbers now, so only people who manage staff there can read them.
- Imports and downloads are written in the activity log, without anyone's details.
- Cells are written as text, so an admission number keeps its zeros and nothing typed by a person runs as a formula.

## Limits

- .xlsx and CSV only, up to 2 MB through the page. Old .xls files and files with a password are refused with what to do.
- Role, campus and department of people already here are not changed by a list. Classes, scores, fees and parents can't be imported.
- Payroll and accounts have their own downloads and are not in the whole-school file. Documents and uploaded files are not in it either. It is a copy of records, not a backup that can be restored in one step.
- 027's undo file drops the details on invites nobody has accepted yet. The invites still work.

Checked by `test/sheets.test.mjs`, `test/bulk.test.mjs` and `scripts/e2e-import.mjs`. An independent reader (`read-excel-file`) opens our Excel files correctly. Not checked: our files opened in Excel itself, or files saved by real Excel, Google Sheets or LibreOffice (the tests build files in their format; Excel on this PC would not run unattended). 027 was rehearsed on Neon: `docs/RELEASE_027.md`.
