# The new master prompt against what exists (24 Dec 2026)

The prompt asks for an audit first, then only what is missing. Most of it is built and live. Statuses come from the code: "Missing" means a search of the server,
the pages and the migrations found nothing. School features are live but switched off (`GRADEPATH_SCHOOLS`).

## Missing or partly built, in the order I suggest

| # | Prompt | Gap | Status |
|---|---|---|---|
| 1 | 6.5 | **Double-entry accounting**: chart of accounts, ledger, journals that must balance, trial balance, income statement, balance sheet, cash flow, payables, closing a period | Live since 24 Dec 2026, school accounts off (`docs/ACCOUNTING.md`) |
| 2 | 8 | **Approval Centre**: one place for results, money, leave, payroll and journals. Students still can't send requests | Live since 24 Dec 2026, school accounts off (`docs/APPROVAL_CENTRE.md`) |
| 3 | 9 | **Document Centre**: transcripts, letters, certificates, templates and versions. Report cards, receipts and payslips keep their own pages | Live since 24 Dec 2026, school accounts off (`docs/DOCUMENT_CENTRE.md`) |
| 4 | 10 | **Global search** across what a person may see | Live since 24 Dec 2026, school accounts off (`docs/SEARCH.md`) |
| 5 | 5.3 | **Import and export**: students and staff from Excel or CSV with a preview, duplicate checks, an error report and safe updates; downloads by role, or everything in one file (`docs/IMPORT_EXPORT.md`). Live since 24 Dec 2026, hidden until school accounts are on. No import of classes, scores, fees or parents | Done, with limits |
| 6 | 12.7, 12.8 | Growth, use and retention over time in Super Admin; the value before a change in the activity log (`docs/GROWTH_AND_HISTORY.md`). Live since 24 Dec 2026 | Done, with limits |
| 7 | 5.4, 6.1 | School trends over time; fees by programme (`docs/TRENDS.md`) | Live since 24 Dec 2026, school accounts off |
| 8 | 10, 11 | Notification choices for staff; rearranging Today (`docs/STAFF_CHOICES.md`) | Live since 24 Dec 2026, school accounts off |
| 9 | 12.3 | An "under review" step for new schools (pending, active, rejected, suspended and closed exist) | Partly |
| 10 | 12.4, 14 | Basic, Professional and Enterprise: the machinery works; prices are the owner's | Blocked |
| 11 | 13.2 | Questions: 2,528 written, 0 approved by a teacher | Blocked |
| 12 | 10 | Email key, SMS provider, longer backups | Blocked |

Library, transport, hostel, clinic and welfare are "may include", so they are not planned.

## The 25 acceptance tests

- **Met (18):** 1 to 9, 14 (students only), 15 to 21 and 24. Item 22 was tightened today by migration 024. All were tested on this PC; real schools haven't used them.
- **Live, school accounts off:** 10 and 11 (double entry and full financial statements), 12 (approvals in one place).
- **Partly:** 13 (built and tested on this PC, not live), 25 (deployed and checked, except a real sign-in).
- **22 and 23:** met on this PC, and the database rules up to 024 are in production.

## Where the prompt and the project differ

- "Do not introduce AI functionality": nothing new is added. The existing Study Pal stays, because the prompt also says to keep student features.
- The prompt puts accounting in its Phase 3. The project's phases 1 to 7 are finished, so the missing parts become phases 9 onwards, one branch each.
