# New API routes

JSON over HTTPS. Signed-in routes use the session cookie. Every write must come from the site's own origin. Errors look like
`{ "error": "…" }`: 400 bad input, 401 not signed in, 403 not allowed, 404 not found or not yours, 409 conflict, 429 too many
tries, 503 not switched on. Lists take `limit` (up to 100 to 500 depending on the list) and `offset`. Amounts are returned in kobo.

| Who | Routes under `/api` |
|---|---|
| Public | `GET, POST admissions/:slug` · `POST applications/status, applications/documents` · `GET, POST centre-page/:slug` · `POST exam/view, exam/start, exam/save` |
| Student | `GET student, student/:id, student/:id/report-cards/:term, student/:id/files/:file` · `POST student/link, student/:id/assignments/:id` |
| Guardian | `GET guardian/children/:id/record, …/files/:file` · `GET, POST guardian/children/:id/messages` |
| School staff, under `schools/:id/` | `dashboard, admissions, applications[/:id[/register]], documents/:id, profiles/:id, promotions, students/:id/(move, code, unlink), attendance, attendance-report, attendance-day, staff-attendance, staff-report, timetable, rooms, periods, lessons[/:id/remove], calendar[/:id[/remove]], assignments[/:id[/attach]], submissions/:id, resources[/:id/archive], files/:id, fees[/:id/archive], invoices[/:id[/void, /pay]], payments[/:id/reverse], reconcile, fee-report, directory[/:user], messages[/:student]` |
| Centre staff | `centres`, and under `centres/:id/`: `dashboard, people, labs, devices, exams, questions, sessions[/:id[/status, /assign, /attendance, /incidents]], incidents/:id, candidates, bookings[/:id/(payment, refund, cancel, move, check-in, seat, new-code, extend)], results, activity` · `POST centre-invites/accept` |
| Organisation | `organisations[/:id/(dashboard, people, campuses)]` · `POST organisation-invites/accept` · `school-organisation/:school[/join, /leave]` |
| Plan holder | `plan/:category/:id[/trial, /checkout, /verify, /change, /invoices/:id]` |
| GradePath admin | `platform/centres[/:id], platform/plans[/:code], platform/customers[/:id], platform/revenue, platform/reminders` |

Hosted checkout also needs `GRADEPATH_ENABLE_HOSTED_CHECKOUT=true` in the gateway. The gateway refuses any path not on its list.
