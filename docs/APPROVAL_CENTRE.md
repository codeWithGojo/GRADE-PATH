# Approval Centre

One page in School Box online with everything that waits for a person's decision. Server: `server/approval-centre.mjs`. Page: `approvals-ui.js`. No database change.

| Kind | Who finds it there | Decided from |
|---|---|---|
| Results | Whoever holds the step it is at (`results.review` or `results.approve`), for their campus and department, in any term | The opened marks |
| Money: expenses, refunds, reversals, discounts, scholarships | `finance.approve`, for their campus, and the step's role if the school set limits (`docs/APPROVAL_LIMITS.md`) | The list |
| Leave | `leave.manage`, for the staff they cover | The list |
| Payroll | `salary.approve`, whole school | The opened payslips |
| Journals | `ledger.approve`, whole school | The list, with every line shown |

- **No rules of its own.** Each part says what is waiting and for whom (`pending` in its own file), and a decision goes to that part's own route, so permissions, the second
  person and the database's checks are exactly as before. The pages for each part still work.
- **Never listed:** what a person asked for or worked on. It is under "You asked for" when they asked, with a way to cancel money, leave and journals.
- A module the school switched off isn't in the list. Applications have their own page, so only a link with their number is shown.
- **Who has the page:** people who can decide on something, people who ask for money, payroll or journals, and everyone once the school has approval steps for results (that is where teachers submit).
- Today counts through the same code, so its numbers and the list agree. Money requests weren't counted there before.
- A payroll that was sent back, changed and sent again can't be approved from a page opened earlier.
- "Your latest decisions" shows a person's own last 20.

## Limits
- Students can't ask the school for anything yet (a change of name, a transfer, a withdrawal), so there is nothing of theirs to approve.
- Requests are decided one at a time. Whoever can decide gets a notice, and an email if they chose it and email is set up (`docs/STAFF_CHOICES.md`).
- At most 500 results, 500 money requests and 500 leave requests, 200 journals and 100 payrolls are listed, the oldest first.

## Tests
`test/approval-centre.test.mjs` (9): for 11 people and everything waiting, being on someone's list and being allowed to approve it are the same thing; salaries, journals and reasons for leave
stay hidden. `scripts/e2e-approval-centre.mjs <folder>` drives the page, also at 360 px.
