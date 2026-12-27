# School finance

Phase 3c of GradePath 2.0, migration 018. It covers a school's own money. GradePath records it and never holds it. Fees, invoices and payments
existed before; this adds everything that needs a second person, and the rest of the school's income and spending.

## Two people

One person asks and another approves. Nothing changes until then, and nobody approves what they asked for, the owner included.

| Request | Who may ask | What approving does |
|---|---|---|
| Reversal of a payment, other income or a paid expense | `finance.reverse` | Marks it reversed. The database fills in the real amount |
| Refund of part or all of a payment | `finance.reverse` | Lowers what the invoice shows as paid. Never more than the payment |
| Discount on an invoice | `finance.invoice` | Adds a line to the invoice and lowers its total |
| Scholarship, a percentage or a fixed amount | `finance.invoice` | Comes off every new invoice until it is ended |
| Expense | `finance.expense` | Lets it be marked as paid. It counts in the statement from that day |

`finance.approve` approves all of them, unless the owner set limits by amount and role (`docs/APPROVAL_LIMITS.md`). A discount typed while sending an invoice is a request too: the invoice goes out in full first.

The database enforces this itself: a line that lowers a bill must name its approved request, an invoice must equal the sum of its lines, and a payment is
reversed only by an approved request. `test/finance.test.mjs` tries to get round each in direct SQL.

## The rest

- **Other income:** donations, hall hire and so on, each with a receipt number. A wrong entry is reversed, not edited.
- **Categories, vendors, budgets:** categories and budgets belong to the whole school (`finance.budget`). A budget has its own dates and compares plan with fact.
- **Statement:** money in and out between two days, by the day it moved, for the whole school or one campus.
- Someone limited to one campus sees, asks for and approves only that campus's money.

## Who has what

Owner and bursar: everything here. Accountant: records payments and income, asks for expenses, sees reports; can't approve, reverse or give discounts.
Principals, administrators, secretaries and teachers: nothing, unless the owner gives them a role. Families see only their own child's invoices, with refunds counted.

## Known limits

- A school where one person does all the money can't approve anything. It needs a second person, for example the owner and a bursar.
- The statement is a record of money in and out, not audited accounts. It has no opening balance, bank balances, assets or debts.
- Salaries aren't in it until Phase 3d. No receipt pictures on expenses, and no notice to the approver.
- A refund makes the family owe that amount again; give a discount too if they don't.
- Migration 018 has run only on PGlite. It must be in the database before this code is deployed, after 016 and 017. Undoing it deletes budgets, vendors,
  other income and requests, so back up first.
