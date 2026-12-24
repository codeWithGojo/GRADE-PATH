# Results approval

Phase 3b of GradePath 2.0, migration 017. A school can have results checked by other people before they are published. It is off until the
school adds steps, and a school without steps publishes as it did before.

## How it works

1. **Set the steps.** School setup, Results approval: up to four, each with a name and who may approve it (`results.review` or `results.approve`).
   Needs `assessment.manage` for the whole school. One button sets the usual two: head of department, then the head of the school.
2. **Submit.** The subject's teacher or the course's lecturer submits one subject of one class, or one course, for a term. Assessments must add up to
   100 and there must be marks. If some students have none, the person is told how many and decides whether to go on.
3. **Approve.** Each step is approved by a different person, in order.
4. **Publish.** A course needs its own approval. A class needs every subject that has scores to be approved; the results board names the ones that aren't.

## The rules

- Nobody approves results they submitted, or in which they entered any mark. Nobody approves two steps. This holds for the owner too.
- From submitting, the marks can't change, and for a course neither can its registrations. The submitter can take it back until the first approval.
- Sending back needs a reason, and approval then starts from the first step. The current approver can do it, or anyone who can give final approval or publish.
- Locked or published results must be reopened before they can be sent back. Reopening alone doesn't make marks editable: they are still approved.
- A submission keeps the steps it was sent with, even if the school changes them later.
- Assessments can't change while anything is submitted or approved this term.
- Everything is in the activity log.

The database enforces these rules itself, so a mistake in the server can't get round them. `test/approvals.test.mjs` tries it in direct SQL.

## Who can do what

| Permission | Given to |
|---|---|
| `results.review` | Owner, principal, administrator, vice principal, head of department |
| `results.approve` (sensitive) | Owner, principal, administrator |

A head of department limited to a department sees and approves only its subjects and courses. A subject without a department uses its class's department.

## Files

`server/approvals.mjs`, `approvals-ui.js`, `migrations/postgres/017_results_approval.up.sql`, `scripts/e2e-approvals.mjs`.

## Known limits

- A school run by one person who also enters marks can't approve them. Keep the steps off, or invite a second approver.
- Staff see returned results in the list; no message is sent to them.
- An existing subject's department can't be changed on screen, only chosen when the subject is added.
- Migration 017 has run only on PGlite. It must be in the database before this code is deployed, after 016.
