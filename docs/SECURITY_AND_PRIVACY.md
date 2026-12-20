# Security and privacy notes (school platform)

Living document, updated at the end of each stage. Not legal advice: the data-protection points need a lawyer's
review before schools are signed up (Nigeria Data Protection Act 2023).

## Tenant isolation

- Every school table has `school_id` and **forced** row-level security in Postgres. Each request runs in a transaction
  that sets `app.user_id`, `app.school_id` (and `app.platform` / `app.credential_hash` where used); policies read them
  through `tenant_user()`, `tenant_school()`, `tenant_platform()`, `credential_hash()`.
- The app must connect as a role with no superuser and no BYPASSRLS. The tenancy service checks this on first use and
  refuses to run otherwise.
- School ids from the browser are only used to *ask*; `inSchool` checks an active membership with an allowed role in the
  database before any read or write. School Boxes never send a school id: it comes from their credential.
- Tests run against real Postgres (PGlite) as that restricted role, and check that one school cannot read or write
  another's rows, devices, results, batches or conflicts (`test/tenancy.test.mjs`, `test/devices.test.mjs`).

## School Box credentials (Phase 3)

| Item | Handling |
|---|---|
| Link code | 20 chars from a 30-letter alphabet (~98 bits), 24 h, single use, stored as SHA-256 only, shown once to the admin |
| Device secret | 32 random bytes (base64url), stored in the cloud as SHA-256 only. On the box: encrypted with Windows DPAPI via Electron `safeStorage`; if that is unavailable it is stored as plain text and the status says `secretProtected: false` |
| Revocation | Immediate: the next call gets 401 `revoked`. The box stops retrying |
| Suspended school | Device calls get 403 `suspended`; staff calls are refused; only platform staff can change school status (trigger) |
| Transport | `https://` required for the cloud address, except `localhost` for development |
| Abuse | Per-IP limits on register (10/10 min), status and sync (60/min); per-user limits on creating schools and codes |
| Audit | `device.issue`, `device.activate`, `device.revoke`, `school.create` in the append-only `audit_log` |

Device routes skip the browser same-origin check on purpose (they carry no cookies); they accept only the
`Authorization: Device` header.

## School records (Phase 2)

| Item | Handling |
|---|---|
| Cross-school references | Every link between school tables is a `(school_id, id)` foreign key: Postgres rejects a class, enrolment or subject link that points into another school |
| Staff invites | 24-byte random token, stored as SHA-256, 7 days, single use, only for the invited email; admin invites only by the owner; all in `audit_log` |
| Teachers | See only students in classes they form-teach or teach a subject in; no staff emails; no editing |
| Roster to School Box | Only id, admission no, full name, class of active, placed students in the current session |
| New box students' PINs | Generated on the box; kept in memory for one print; never sent to the cloud or written to disk |

## Personal data held

| Where | What | Who can see it |
|---|---|---|
| School Box (school's computer) | Student name, login id, class, PIN hash, answers, scores | Staff signed in to that box |
| GradePath cloud (`exam_results`) | Student name, login id, class, exam title, score, per-subject breakdown, submit time, box id, linked student id | That school's owner, admins, teachers |
| GradePath cloud (`students`, `enrolments`) | Admission no, full name, gender and date of birth (both optional), status, class per session | Owner, admins; teachers for their classes, without date of birth |
| GradePath cloud (`school_invites`) | Invited staff email and role | Owner, admins |

The school is the data controller for its students' records; GradePath processes them on its behalf (owner decision,
20 Dec 2026). Needed before launch: a data-processing agreement, a retention period for synced results, a way for a
school to export and delete its data, and a privacy notice for students and parents.

## Known gaps

- No retention or deletion job yet for synced results or for students who left.
- Accepting an invite needs the matching signed-in email, not yet a verified one.
- Rate limits are per IP; many schools behind one carrier NAT share a limit (generous enough for now).
- Conflicts are recorded but not yet resolvable from the UI.
- `exam_results.detail` is stored as received after validation of the top-level fields; its size is capped by the
  2.5 MB request limit, not per item.

## Phase 4: scores and report cards

| Store | What | Who can read |
|---|---|---|
| GradePath cloud (`scores`) | Each student's marks per assessment, subject and term; who entered them | Admins; the subject's teacher; the class's form teacher |
| GradePath cloud (`report_comments`) | Form teacher and principal comments, attendance days | Admins; the class's form teacher |
| GradePath cloud (`assessment_components`, `grading_bands`, `result_locks`) | The school's marking scheme, grades and lock state | Staff of the school |

- Role checks run inside the school's Postgres transaction, so a request for another school's class or student finds
  nothing (row-level security) before any role rule applies.
- A teacher only reaches score sheets for subjects assigned to them, and the broadsheet and report cards only for a class
  where they are the form teacher.
- Locked and published results are protected by a database trigger as well as the app.
- Score saves, School Box imports, scheme and grade changes, and lock/publish/unlock are written to the audit log.

## Phase 6: parents and guardians

| Store | What | Who can read |
|---|---|---|
| `guardians` | Guardian name, email, optional phone, status, email preference | Admins; the guardian (own rows) |
| `guardian_links` | Child, relationship, consent time/account/version, revocation time/account/reason | Admins; the guardian (own links) |
| `guardian_invites` | Hashed one-time codes | Admins; the code holder (by hash) |
| `notifications` | Title, short text, related child, email status | The recipient; the school |
| `guardian_access_log` | Which guardian viewed which child's list/page/report card, consent events | Admins (append-only) |

- Access needs a school-issued code, the matching (verified) email and explicit consent; an admission number is never enough.
- Every guardian request starts from the account's own consented links and is re-checked inside the school's context.
- Guardians see published results only; other students' highest and lowest marks are removed from their copy.
- Emails never contain marks or announcement text.
- Known gaps: no retention job for notifications and access logs; no scheduled email sender yet; a suspended school's
  guardians simply see nothing (no message explaining why).
