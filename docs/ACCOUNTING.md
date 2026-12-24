# School accounting (migration 025)

Double-entry books for a school, in School Box online under **Finance > Accounting**. It is an optional module, and nothing is recorded
until the owner opens the books. Built and tested on `feat/phase-9-accounting`; not merged, not in production.

## How it works

- **Money records stay where they are.** Every invoice, cancelled invoice, payment, refund, reversal, discount, expense, other income and
  paid payroll writes its own balanced entry, whoever records it and even while the module is switched off. One view in the database,
  `ledger_events`, says what each of them means in the books.
- **Opening.** The owner chooses the first day and types the cash and bank balances. What families owed and which bills were unpaid that
  day come from the records; the rest is the opening balance. Records from that day on are written in.
- **Accounts.** Nine built-in ones, one for each income or expense category, and any the school adds.
- **Journals** cover what no other page records: a loan, a bus, cash taken to the bank. One person asks, another approves. A posted journal
  is undone by a second journal, never edited. Journals can't touch "Fees owed by families" or "Bills to pay".
- **Closing a period.** Nothing is added to a closed period. A late record still saves, counts on the first open day, and keeps its real
  date beside it. Reopening needs a reason, and the activity log keeps it.
- **Statements:** income statement (for one campus too), balance sheet, cash flow, trial balance. Print or download as a spreadsheet file.
- **Self-check.** Each visit compares the books with the invoices, payments and expenses, and says so if they differ.

| Record | Debit | Credit |
|---|---|---|
| Invoice | Fees owed; discounts (scholarships) | School fees |
| Payment | Cash or bank | Fees owed |
| Refund | Fees owed | Cash or bank |
| Discount | Discounts | Fees owed |
| Expense approved, then paid | Its category, then bills to pay | Bills to pay, then cash or bank |
| Other income | Cash or bank | Its category |
| Payroll paid | Salaries | Deductions to pay over; cash or bank |

## Who may do what

| Permission | Allows | Held by |
|---|---|---|
| `ledger.view` | Read the books and statements | Owner, Bookkeeper |
| `ledger.post` | Add accounts, ask for journals | Owner, Bookkeeper |
| `ledger.approve` | Open, close, reopen; approve someone else's journal | Owner |

Books show the total paid in salaries, so bursars, accountants and administrators don't get them automatically, and GradePath's own staff
can't read them. If a payroll holds one person, its total is that person's pay.

## What the database itself refuses

An entry whose debits and credits differ; changing or deleting an entry; adding a line to one; an entry in a closed period; the same record
written twice; a journal approved by the person who asked; opening or closing without the permission; reading another school's books.

## Limits

- Transfer, POS, cheque and "other" all go to the one Bank account. Move money to a second bank account with a journal.
- Salaries count on the day they are paid, not the month worked. There is no depreciation; use a journal.
- Reversals count on the day they were approved, so the older statement under Money can differ between two periods.
- An owner who works alone can't approve their own journals.
- Statements are not audited accounts. An accountant should review them before a school relies on them.
- Not tested yet: several people recording money at the same moment. The locks for that are written, but neither this PC's test database nor
  the Neon rehearsal could run two at once (`docs/RELEASE_025.md`).

## Undoing it

`025_accounting.down.sql` removes the books, journals and closed periods, and restores every rule at 024 exactly. Money records are not touched.
Put the database first, then the site: today's site works with 025, and the new site works without it, showing no Accounting page.

## Tests

`test/accounting.test.mjs` (11), `scripts/e2e-accounting.mjs <folder>`, and `test/migration-owner.test.mjs` for the undo.
