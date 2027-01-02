# Stand-ins, deadlines, reminders and reports for money approvals

What happens when the person whose turn it is is away or slow. Migration 032, on top of approval limits (`docs/APPROVAL_LIMITS.md`). Rules: `server/approval-timing.mjs`, `server/notices.mjs` and the
database; page: the Approval Centre (`approvals-ui.js`). With nothing set, everything works as before. Nothing here ever approves or rejects by itself.

## Stand-ins
- **Who chooses:** anyone who can approve money names their own. Someone with `finance.limits` can name one for others, never for an owner and never themselves. For one person at a time, 90 days at most, starting within 180 days.
- **The stand-in must already be able to approve money** at that campus, so nobody gains `finance.approve`. They gain the absent person's turn, even where their own role stops at a smaller amount.
- **Never** for what the absent person asked for, never for what the stand-in asked for, and never when either has already approved it. Once a stand-in has approved for someone, that person can't take another step of it. A stand-in's stand-in has no say.
- **Checked at every decision:** if either person loses the role or is suspended, the stand-in stops working at once.
- **For an owner,** a stand-in takes only the owner's own step, not the steps before it.
- **Ended by** the absent person, the stand-in, or someone with `finance.limits`. Both are told. Both names stay on the request and in the activity log, written by the database, not sent by the page.

## Deadlines
- One number for the school, 1 to 30 working days for each step, or none (`finance.limits`). Monday to Friday; public holidays count as working days.
- Each step's days start when it becomes that step's turn. Requests already waiting keep what they were sent with.
- A late request shows as late and keeps waiting.

## Reminders
- **By themselves,** in the daily job (`/api/jobs/daily`), on weekdays: to those whose turn it is on the working day before it is due; once late, to them and the owner, then once a week. Each goes out once. Before it is late the owner hears only when nobody else can decide.
- **They need `CRON_SECRET` on the server.** Without it the daily job doesn't exist and only the button below works.
- **By whoever asked:** the "Remind" button, once a day for each request, from the day after it was sent.

## Report
"How long money approvals take", for the whole school's `finance.report`: how many were decided, the usual (middle) and longest time, steps on time, by kind, step and person, and what waits now. People are in name order, not ranked. Cancelled requests are left out. Times include nights and weekends. 400 days at most.

## Limits
- Money requests only: not results, leave, payroll or journals.
- Stand-ins take turns on requests that have steps. Without approval limits everyone with `finance.approve` can decide already.
- A reminder run stops after about 20 seconds and leaves the rest for the next day.

## Putting it live
Migration 032 is in production since 2 Jan 2027. Anywhere else, apply it **before** the new code: the new code reads its columns. The earlier code works with it applied. Steps and rehearsal results: `docs/RELEASE_032.md`.
The undo (`032_approval_timing.down.sql`) keeps every request and approval, and removes stand-ins, deadlines and who was stood in for.

## Tests
`test/approval-timing.test.mjs` (14, also in direct SQL) and `scripts/e2e-approval-timing.mjs <folder>` (also at 360 px, dark).
