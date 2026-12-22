# School management

Screens: "Run your school" on `/for-schools` (`school-ops-ui.js`), `/apply`, `/my-school` and `/parents` (`student-ui.js`).
Services: `admissions`, `attendance`, `timetable`, `coursework`, `school-finance`, `school-portal`, all built on `school-kit.mjs`.

| Area | What works |
|---|---|
| Admissions | Public form per school, a one-time application code, documents (PDF, JPEG, PNG, 2 MB, type checked from the content), review, approve or reject with a note, register with an automatic number, guardian code |
| Students | Profile, guardians, history, promote or repeat or graduate a class, class change, transfer out, return, one-time login code |
| Attendance | Class and staff registers, corrections, one notice per absence to consenting guardians, day summary, term record |
| Timetable | School day, rooms, lessons, clash refusal for class, teacher and room, draft and publish |
| Calendar | Terms, holidays, exams, events, deadlines; for everyone, staff or one class |
| Assignments | Draft, publish, close, files, late work, marks, feedback; learning resources |
| School fees | Fee structure, class invoices, part payments, receipts, reversal with a reason, statement matching, totals. GradePath never holds this money. |
| Staff | Directory, records, duties, employment status |
| Messages | Parent to form teacher and admins, and back |

## Who can do what

Owner and admin: everything. A teacher: own classes and subjects, own form class's register and messages. A **duty** (admissions,
attendance, timetable, calendar, finance) adds one area to a teacher. A student or guardian sees only a linked record, and only
published results and timetables. The server checks each request, and row-level security checks it again.

## Known limits

- An assignment holds one file when handed in, and attachments are stored in Postgres. Move files to object storage before large use.
- Withdrawn applications, teacher class cover and part-day attendance have no screen.
- Parents pay the school directly; there is no online school-fee payment.
