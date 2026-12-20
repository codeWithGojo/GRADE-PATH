# Phase 2: school records core

Branch `feat/saas-phase-2-school-core`, cut from `feat/saas-phase-3-school-box-sync` (it needs Phase 3's migration 005
and device service). Merge the Phase 3 branch first.

## What a school can do

On **For schools → Your school on GradePath** (owners and admins unless noted):

| Section | Actions |
|---|---|
| Year and terms | Add a session (`2026/2027`), add its first/second/third term with optional dates, make one term current. The current term's session is the one students are placed into. |
| Classes and subjects | Add classes (name, level Primary 1–SS 3 or Other, form teacher), add subjects, tick which subjects each class takes and who teaches each, archive a class. |
| Students | Add one student, or paste a list (`admission no, full name, class[, gender]`, commas or tabs from Excel; up to 2,000; all-or-nothing with the failing line named). Move a student's class for the current session, mark a student as left. Students need no GradePath account. |
| Staff | Invite by email as teacher (owner or admin) or admin (owner only). The page shows a one-time invite code to pass on; the person signs in **with that email** and enters it under "Got an invite code?". Codes last 7 days. Remove a teacher (clears their class links) or an admin (owner only); cancel pending invites. |
| Teachers | See the current term, their classes (form class or a subject they teach), and those classes' students. No editing. Staff emails are hidden from them. |

## School Box class lists (down-sync)

A linked School Box downloads the current session's class lists (`GET /api/device/roster`) at most every
30 minutes, and on **Sync now**:

- Only active students placed in a class, with admission number, full name and class. No dates of birth or other details.
- A box student already linked to the cloud student is updated (name, class). A box student with the same login ID
  as the admission number (`GSS/2026/014` → `GSS-2026-014`) and no link is linked, keeping its PIN. Anyone else is
  added with a new 4-digit PIN.
- Login IDs and PINs of existing box students never change, and no box student is deleted.
- New students' PINs are held in memory only. The box window shows **Print login cards**, which prints them once.
  If School Box closes first, reset those PINs on the staff page.
- Results uploaded afterwards carry the cloud student id; GradePath stores it only if that student belongs to the
  box's school (`exam_results.student_id`).

## API (all behind `GRADEPATH_SCHOOLS=on`; roles checked in Postgres)

| Method and path | Who |
|---|---|
| `GET /api/schools/:id/overview` | Staff: current term, sessions + terms, classes (teachers: theirs) with student counts and subject links, subjects, staff |
| `POST /api/schools/:id/sessions` `{name}` | Owner, admin |
| `POST /api/schools/:id/terms` `{sessionId, number, startsOn?, endsOn?}` | Owner, admin |
| `POST /api/schools/:id/terms/:termId/current` | Owner, admin |
| `POST /api/schools/:id/classes` `{name, level, formTeacherId?}`; `POST …/classes/:classId` `{name?, level?, formTeacherId?, status?}` | Owner, admin |
| `POST /api/schools/:id/classes/:classId/subjects` `{subjects: [{subjectId, teacherId?}]}` (replaces the set) | Owner, admin |
| `POST /api/schools/:id/subjects` `{name, code?}` | Owner, admin |
| `GET /api/schools/:id/students?classId=&status=` | Staff (teachers: their classes) |
| `POST /api/schools/:id/students` (one student, or `{students: [...]}`); `POST …/students/:studentId` | Owner, admin |
| `GET/POST /api/schools/:id/invites`, `POST …/invites/:inviteId/revoke` | Owner, admin (admin invites: owner) |
| `POST /api/schools/:id/staff/:userId/remove` `{role}` | Owner, admin (admins: owner) |
| `POST /api/invites/accept` `{token}` | The invited email, signed in |
| `GET /api/device/roster` | A linked School Box |

## Database

`migrations/postgres/006_school_core.up.sql` (+ `.down.sql`), additive: `academic_sessions`, `terms` (one current per
school, enforced by a partial unique index), `classes`, `subjects`, `class_subjects`, `students`, `enrolments`
(one class per student per session), `school_invites` (token stored as SHA-256), and a nullable
`exam_results.student_id`. Every cross-table reference is a `(school_id, id)` foreign key, so a row cannot point at
another school's records even if the app were wrong. Forced row-level security on all.

School Box: `school-box/drizzle/0004_cloud_roster.sql` adds `students.cloud_id` (unique per school when set).

Production: apply 006 with the other pending migrations (`npm run migrate:postgres -- --dry-run`, then for real),
after a backup. Steps in `docs/PHASE_3_SCHOOL_BOX_SYNC.md` § "Turning it on". Rollback: `006_school_core.down.sql`
(drops school records: export first).

## Not in this phase

- Emailing invites (the code is shown to the admin to pass on; email sending can be added when the mailer is set up).
- Promoting a whole class to the next session in one step; student photos; parents (Phase 6); timetables.
- Requiring a verified email to accept an invite (today: the signed-in email must match the invite).
