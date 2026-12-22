# Independent CBT centres

A centre is its own customer. It needs no school. Screens: `/cbt-centres` for staff and `/exam-hall` for candidates (`centre-ui.js`).
Service: `server/centres.mjs`. The clock and marking come from the existing engine, `cbt.js`.

**Flow:** register → send details → GradePath approves → labs and computers → exam → session → bookings → identity check and check-in →
start → live view → finish → results (CSV).

| Role | Can do |
|---|---|
| Owner | Everything, including managers and the GradePath plan |
| Manager | Labs, exams, sessions, bookings, payments, results, invigilators |
| Invigilator | Own sessions: identity, check-in, extra time, incidents, faults. No results or payments. |
| Candidate | One booking, with a one-time code. No account. |
| GradePath admin | Approve, refuse, suspend, reactivate. Can't read results. |

## Rules the database holds

One session per lab at a time, never more seats offered than the lab has, one person per seat and one booking per person per session. Plan limits are checked by the server.
Questions are fixed when an exam opens. Every change goes in an activity log that nobody can edit.

## Known limits

- GradePath's bank is practice material. Most of it still says "needs teacher review". Use your own questions for graded exams.
- Objective questions only. No essay marking.
- Centre fees are recorded by hand. Candidates can't pay online.
- Full-screen and tab-switch detection exist in School Box, not here. Supervision is by invigilators.
- Seats are numbered, not tied to a named computer.
