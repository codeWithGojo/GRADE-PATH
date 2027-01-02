# Approval limits

The owner decides which role approves how much money, and who approves after whom. Migration 030. Rules: `server/approval-limits.mjs` and the database; page: "Approval limits for money"
in the Approval Centre (`approvals-ui.js`). With no limits set, everything works as before: one approval, any amount.

- **Covers** expenses, refunds, reversals, discounts and scholarships.
- **A limit** has one to six amounts, the last with no top, and for each one to four roles that approve in turn. It is for one campus or the whole school, and one kind of request or all.
  The closest is used: campus and kind, campus, kind, everything.
- **A limit only narrows.** The person still needs `finance.approve` at that campus, and must hold the step's role at the moment they decide. The owner can take any step, and an owner's approval also
  covers the steps before the owner's own.
- **Different people.** Nobody approves their own request or takes two steps. If the only owner asks, the owner's step is dropped and someone else who can approve money decides.
- **Turning down** needs the same authority as the current step, and a reason.
- **One amount in pieces.** Requests within some days (7 at first, 0 to 90) count together: expenses for the same vendor, or the same person and category; the rest for the same student. Reversals don't.
  The total chooses who approves. Approvers see the other requests' numbers and the total, with no accusation. Cancelled and rejected requests don't count.
- **A percentage scholarship** has no amount yet, so it takes the highest amount's steps.
- **What already waits keeps its steps** when a limit changes; requests sent before this version keep needing one approval. An amount can't be changed after sending: cancel and ask again.
- **Setting limits** needs `finance.limits`, which only the owner has at first. Every change is in the activity log with the old and new rule. A role named in a limit can be given out only by
  someone who may set limits, so nobody can hand themselves a larger amount.
- **A page opened earlier** can't approve a later step: the decision names its step, and the database takes each step once.

## Limits
- Payroll and journals keep their own single approval. Money requests have no department, so there is no limit by department. Steps go one after another, never at the same time.
- Splitting across different categories without a vendor isn't noticed.
- Stand-ins, deadlines, reminders and reports: `docs/APPROVAL_TIMING.md`. If nobody holds a step's role, only the owner can take it, and the page says so.

## Tests
`test/approval-limits.test.mjs` (14, also in direct SQL) and `scripts/e2e-approval-limits.mjs <folder>` (also at 360 px, dark).
