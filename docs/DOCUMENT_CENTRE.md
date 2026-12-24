# Document Centre

One page in School Box online to issue letters, certificates, transcripts and fee statements, find what was issued, and write the templates.
Server: `server/documents.mjs`. Page: `documents-ui.js`. Database: migration 026 (with an undo). **026 is not in production yet.**

| Document | Made from | Who issues it | Who else reads it |
|---|---|---|---|
| Letter or certificate for a student | A template and the student's record | `documents.issue`, for their campus | Whoever may issue it |
| Academic transcript | Published results only: classes, courses, or both | `documents.issue` and `results.view` | Whoever may issue it |
| Statement of account | Invoices and payments | `finance.invoice` | `finance.view` |
| Letter or certificate for staff | A template and the staff record | `documents.staff` and `staff.view`, never about yourself | Whoever may issue it |

Templates need `documents.manage`. Owner, principal and administrator have all three document permissions; vice principal and registrar have `documents.issue`.

- **An issued document never changes.** It keeps its words, figures and template version. A mistake is put right by issuing a new version (same number, v2) or withdrawing it, with a reason.
  The database refuses edits and deletes even if the app is bypassed.
- **Missing details stop it.** If a template asks for a date of birth that isn't on record, nothing is issued and the page says what is missing. Up to 200 letters go out together, or none do.
- **Sharing is a choice each time.** A shared document appears in My school, on the parent's page (with the Parent Portal on) or under My documents. A withdrawn or replaced one disappears from there.
  Staff notes, such as the reason for a correction, are never sent to them.
- Someone who sees one campus's bills issues a statement that says it covers that campus only.
- Six ready wordings to start from. A school reads, changes and saves them; none is added by itself.
- Each document prints on its own page, with the school's name and address, and its badge if it has one. Issuing, opening, sharing, correcting and withdrawing are in the activity log.

## Limits
- Report cards, invoices, receipts, payslips and financial statements stay on their own pages; the centre links to them.
- Graduated students and people who have left can't open My school, so they need paper or a PDF.
- The badge is the school's current one, not the one at the time of issue. Every other part of a document is kept.
- There is no public page where someone else can check that a printed document is genuine.
- A student gets a notice when a document is shared, and so do the parents when the Parent Portal is on. Parents who want emails get one too, once the email service has its key.
- An owner who is the school's only administrator can't issue a letter about themselves.

## Tests
`test/documents.test.mjs` (12) and the isolation tests. `scripts/e2e-documents.mjs <folder>` drives the pages, counts printed pages and checks 360 px.
With 20,000 documents the list opens in under 0.2 s on this PC; 200 letters are issued in 2.6 s.
