# GradePath question bank: JAMB UTME 2027

Target: 800 approved questions in each of the 25 UTME subjects (20,000). Current numbers: `reports/tracker.md`.

| Folder | What it holds |
|---|---|
| `subjects/catalogue.json` | The 25 subjects. Further Mathematics is not a UTME subject, so it is not here. |
| `syllabus/` | For each subject: the JAMB 2027 PDF used, its SHA-256 and the date it was downloaded |
| `topics/` | Topic map: each syllabus heading, its page in the PDF, and its share of the 800 |
| `questions/<subject>/batch-NNN.json` | The questions. One file per batch; this is the only copy to edit |
| `reports/` | Tracker, coverage per subject, quality control, duplicates (generated) |
| `validation/latest.json` | Result of the last full check (generated) |

## Status of a question
`draft` → `pending_review` → `approved` → `published`, or `rejected` / `archived`.
Automatic checks can only take a question to `pending_review`. Approval needs a named person. Students see `published` questions only.
Every question so far is an AI-drafted GradePath original. None is a JAMB past question, and none may carry an exam year.

## Commands (run from the repository root)
| Task | Command |
|---|---|
| Check everything and refresh the reports | `npm run qbank` |
| Add a batch from a text sheet or CSV | `node scripts/qbank/compile.mjs mathematics my-batch.txt` (formats are described in that file) |
| Make a spreadsheet for a teacher | `node scripts/qbank/review.mjs sheet mathematics maths.csv` |
| Record a teacher's approval | `node scripts/qbank/review.mjs approve mathematics batch-001 --reviewer "Full name"` |
| Release approved questions to students | `node scripts/qbank/review.mjs publish mathematics batch-001 --reviewer "Full name"`, then deploy |
| Turn down single questions | `node scripts/qbank/review.mjs reject mathematics MTH-1.1-0002 --reviewer "Full name"` |
| Rebuild the maps from the PDFs | `node scripts/qbank/syllabus.mjs <folder with the PDFs>` (needs `pdftotext`) |

## What the checks cover
Format, syllabus topic, four different options, answer key, explanation length, maths the app can display, repeated
calculation where a question has one, balanced answer letters, and duplicates (exact, same question with other numbers,
close rewording) against this bank and GradePath's older questions. They cannot tell whether a fact is right.

## Known gaps
- Topic shares of the 800 are GradePath's own weighting. JAMB publishes a question breakdown only for some subjects (for example Use of English and Yoruba).
- The Use of English syllabus sets 10 questions on a reading text but does not name it. The press reports *Wounds to Wings* (Samuel Adekoya) for 2027. 99 questions on it are written (Use of English batch 2), from a copy whose copyright page names JAMB.
- Set books in Literature, Hausa, Igbo and Yoruba need the texts themselves. Hausa, Igbo, Yoruba, Arabic and French need a fluent reviewer.
- Course-by-course subject requirements are not included; the app checks only the general rule and links to JAMB IBASS.
