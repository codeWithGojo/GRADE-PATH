# Staff notifications, and arranging Today

Built on `feat/phase-16-staff-choices`. Needs migration 028 (`docs/RELEASE_028.md`), in production since 24 Dec 2026. Live since 24 Dec 2026, hidden until school accounts are on.

## What it does

- **Notifications** (School Box, under Home) lists the last 50 for this person at this school, with a count in the menu and a link on Today. Before this, a parent's message and plan notices were stored for staff but School Box had nowhere to read them.
- **Two new kinds:** something needs your decision (leave, money, results, payroll, journals), and an answer to something you asked for, with the reason if there is one.
- **Choices:** each kind can be turned off. Email for a kind is off until the person ticks it, and the tick appears only once email is set up on GradePath. Plan notices to owners and administrators can't be turned off.
- **Arrange this page** on Today: move a part up or down, or leave it out. "Waiting for you" can move but always shows. The list for a new school, Finish setting up, stays at the top.
- Choices are saved with the account, so they are the same on every device. (Pinned menu pages are still kept per device.)

## How it works

- `server/notices.mjs`. After a request is saved, everyone with a permission that might fit is checked against the Approval Centre's own list, and only those it would let decide are told. There is no second set of rules.
- When someone decides, or the request is taken back, the notice is marked read for the others. For results with several steps, the next step's approvers are told.
- A kind that is off is left out when the list is read and when email is sent. Turn it back on and the recent ones show again.
- A notice names the request, never an amount or pay. An email doesn't name anything: only that something waits, and at which school.
- If telling people fails, the request itself is still saved, and the server log says so.
- A person's choices can be read and changed only by them (database rules). GradePath's email step can read them, to know whether to send.
- The Parents page no longer lists what someone gets as a member of staff.

## Limits

- The count updates when Today or Notifications is opened, not by itself. There are no phone push notifications.
- Only the first 60 people who could decide are told.
- New applications, registers due and work to mark are on Today, but don't send a notification.
- Requests already waiting when this goes live don't get one; they are on Today and in the Approval Centre.
- Not measured: how much longer sending a request takes in a school with many approvers, or on Neon.

## Undoing 028

`migrations/postgres/028_staff_choices.down.sql` removes everyone's choices and the two new kinds of notice. Requests, decisions and other notices stay.

## Checks

`test/notices.test.mjs` (6 tests), `scripts/e2e-notices.mjs`, and migrations 1 to 28 applied, undone and applied again.
