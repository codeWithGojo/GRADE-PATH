# WAEC practice

An extension of the student site at `/waec-practice`. It uses the same timed-session engine as the JAMB mock (`cbt.js`), but its own syllabus data, questions and storage. JAMB and WAEC never share a syllabus or a question.

## Where things are

| What | Where |
| --- | --- |
| Syllabuses for 64 subjects, from the WAEC PDFs the owner supplied | `GradePath-Question-Bank/waec/subjects/`, made by `scripts/waec/build.mjs` from `scripts/waec/syllabus-*.txt` |
| Study facts, in GradePath's own words | `GradePath-Question-Bank/waec/facts/` (see its README) |
| Calculation templates | `waec-calc.js` |
| Question and paper maker | `waec-generate.js` |
| Checks, marking, results, advice, past-question counts | `waec-core.js` |
| Student screens | `waec-ui.js`, `waec.css` |
| Server | `server/waec.mjs`, `server/waec-ai.mjs` |
| Reviewers' desk in Super Admin | `server/waec-office.mjs`, "WAEC questions" in `admin/admin.js` |
| Tables | `migrations/postgres/031_waec.up.sql`, and number 8 in `server/migrations.mjs` |

After changing a syllabus or a fact, run `node scripts/waec/pack.mjs`. A test fails when `server/waec-data.json` is out of date.

## Which questions students see

1. **Published questions.** Made, written or generated, then approved by a named person, then published. The database refuses an approved or published question without a reviewer's name.
2. **Questions made on the spot from unchecked study facts.** Only when `GRADEPATH_WAEC_DRAFTS=on`, for both the build and the server. Each one says "Not yet checked by a teacher". Off by default.
3. **Questions a student asks the AI to write.** Needs the AI key and a signed-in student. The AI answers its own objective questions blind, and any it disagrees with are dropped. They say "Not yet checked by a teacher", and also wait for review.

## Labels

Every question has one source: official past question (used with permission), older exam question (approved for use), GradePath practice question, or GradePath challenge question. Only the first two may carry a year, and they need a year and a written permission. A made question can never be changed into a past question. GradePath holds no past questions today, and the page says so.

## Marking

- Objective: automatic.
- Theory without AI: compares words and figures with the marking points. Final answers must match in value. The student can correct each point.
- Theory with AI: marks against the same points, with a reason for each. A point can never earn more than it carries. The same answer is marked once and kept.
- All theory marks are called a practice estimate, never a WAEC result.

AI marking and writing use the Study Pal's daily allowance, plus an hourly limit for each person. A failed request is given back.

## API

| Address | Who | Does |
| --- | --- | --- |
| `GET /waec/index.json`, `/waec/<subject>.json` | anyone | Subjects, syllabus, and facts when drafts are on |
| `GET /api/waec/bank?subject=&after=` | anyone | Published questions, 400 at a time |
| `GET`, `POST /api/waec/attempts` | signed in | Finished papers (numbers only, never answers) |
| `POST /api/waec/mark` | signed in | AI marking, or a question about the marks |
| `POST /api/waec/generate` | signed in | New AI questions |
| `POST /api/waec/flags` | signed in | Reports a wrong question |

## Switching it on

1. Apply migration 031 to production (needs the owner's yes). Until then the page works, papers stay on the device, and the bank is empty.
2. Super Admin → WAEC questions → make, read, approve and publish.
3. Optional: `OPENAI_API_KEY` for AI marking and writing (paid), `GRADEPATH_WAEC_DRAFTS=on` for unchecked practice.

## Not covered yet

- Own-language papers: Hausa, Igbo, Yoruba, Edo, Efik, Ibibio have a syllabus but no questions. They need a speaker of each language.
- Practical, drawing, listening and oral papers: mostly no questions. Diagrams and recordings can't be answered on the page yet.
- Literature set books, and parts of some arts papers. A mock says which sections are short, and its marks and time shrink to match.
- Subject codes are GradePath's own; official ones were not in the PDFs.
