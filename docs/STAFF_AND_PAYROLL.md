# Staff leave, workload, salaries and payroll

Migration 020. Two optional modules a school can switch off: **Leave and workload** (`hr`) and **Salaries and payroll** (`payroll`).

## Who can see salaries

| Person | Sees |
|---|---|
| Owner | Everything |
| Payroll Officer (new ready-made role, given by the owner for the whole school) | Salaries and payroll. Can't approve |
| Principal, administrator, bursar, accountant | No salaries. The Money statement says salaries aren't in their figures |
| Any member of staff | Their own payslips, once that payroll is marked as paid |
| GradePath's own staff | Nothing. These rules ignore the platform switch that opens other tables |
| Another school | Nothing |

The database enforces this, not only the pages. `test/payroll.test.mjs` proves each row in raw SQL. A role with a salary permission given for one campus
opens nothing: salaries are for the whole school. Nobody can give a salary role unless they hold those permissions themselves.
The activity log says who did what and when, never how much, because principals and administrators read it.

**The limit of this:** whoever holds the database owner's password can read any table. Keep it to one person.

## Payroll

1. Set each person's salary, from a salary structure ("Grade level 8") or by hand. A new salary has a start date; old ones are kept.
2. Start a payroll. A monthly one takes everyone with a salary that month, except people suspended or marked as left. An extra one starts empty.
3. Change payslips while it is a draft, then send it for approval.
4. Someone else approves. Anyone who made, sent or changed it can't. They see what changed since the last month.
5. Pay staff from the bank, then mark it as paid. Staff see their payslips.

An approved or paid payroll never changes. A mistake is put right with an extra payment or on the next month's payroll. Payslips stay if someone's account is deleted.
A school where only the owner has a salary role can't approve payroll until a second person is given one.

## Leave

The school sets its kinds of leave, with days a year if it wants. Days are counted from Monday to Friday; public holidays aren't taken off. Nobody decides
on their own leave. Only the person and whoever manages their leave can read the reason, and the log keeps neither the reason nor the kind.
Going over the yearly days is shown to whoever decides, and isn't refused.

## Workload

Counted from the current term's timetable, class subjects, courses and form classes. Teachers see their own; heads see their campus or the school.

## Not included

- Tax (PAYE), pension and other statutory amounts aren't worked out. The school types them, and records what it sends on as expenses.
- GradePath doesn't pay anyone, and doesn't store staff bank account numbers.
- Unpaid leave doesn't change pay by itself.
- Staff performance reviews (brief 3.6) aren't built.

## Checks

`node --test test/payroll.test.mjs` and `node scripts/e2e-payroll.mjs [folder]`.
