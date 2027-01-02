# WAEC question system: audit and plan (28 Dec 2026)

Branch `feat/phase-46-waec`. Asked for by the owner in the "GradePath 2.0: WAEC question intelligence" brief, with 66 WAEC syllabus PDFs
(65 different; the two Business Management files are the same).

## What exists today

| Area | Found |
|---|---|
| WAEC curriculum | None. "WAEC" is a label on a few sample questions (`bank-content.js`, `catalog.js`) and the subject plans at `/exam-prep` (`exams.js`). |
| WAEC question bank | None. `GradePath-Question-Bank/` holds JAMB 2027 only: 25 subjects, 7,045 questions, none approved by a teacher. |
| Exam engine | `cbt.js` (timer, saved answers, flags, auto-submit) is general. Its screen, `cbt-ui.js`, is JAMB's. `exam-screen.js` runs server exams, objective only. |
| Theory | Shown as reading in the library. Nothing marks it. |
| Generation | A five-question quiz inside the tutor (`server/tutor-core.mjs`). AI has no key in production, so it is off. |
| Storage | No question tables in SQLite or Postgres; `migrations/drafts/question_bank.up.sql` was never applied. Practice attempts are in migration 013. |
| Admin | Super Admin (`server/admin-app.mjs`) has no question tools. |
| Results and history | JAMB mock history is in the browser; Practice saves to the account. |

## Rules this follows
- WAEC and JAMB stay separate: own syllabus data, own files, own storage keys, own tables.
- The structure of each paper comes from that subject's PDF. Anything not in a supplied PDF is marked `verified: false` and says so on screen.
- No past question, year or official answer is ever made up. A question counts as past only with a year, paper and licence.
- A generated question never calls itself official, and is labelled "not reviewed" until a named person approves it.
- A theory mark is a practice estimate, never a WAEC result.
- Automatic checks can only move a question to `pending_review`. The bank publishes nothing by itself.

## Design
1. **Syllabus** `GradePath-Question-Bank/waec/`: a compact map of subjects, papers and topics. `scripts/waec/build.mjs` finds every topic heading in the PDF's own text, records the page and the file's SHA-256, and stops if one is missing. Headings and our own wording are kept, not WAEC's text.
2. **Engine** `waec-core.js` (browser and server): seven levels, formats, validation, papers, marking, analytics, recommendations, past-question history. The session is `cbt.js`.
3. **Generator** `waec-generate.js`: works without AI and offline. Calculation questions work their answers out in code; knowledge questions are built from study facts written for each topic.
4. **Server** `server/waec.mjs`: AI generation and marking (on the tutor's allowance), saved attempts, error reports, published questions.
5. **Database** migration `031_waec` and its SQLite twin. Not applied to production without the owner's yes.
6. **Super Admin**: generate, review, edit, approve, reject, publish, archive, reports, history.
7. **Student page** `/waec`, reusing the CBT screen's styles.
