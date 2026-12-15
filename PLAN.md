# Phase 1 plan: exam core + design quick wins

Branch: `feat/phase-1-exam-core`. Constraints kept: no framework, no new runtime dependencies, works offline after first visit, files must be added to `scripts/build.mjs` and `sw.js` allowlists.

## New files

| File | Purpose |
|---|---|
| `bank.js` | `GradePathBank`: question schema (`normalizeQuestion`, `validateQuestion`), `sourceLabel`, library browse/filter, practice-set builders (year, topic, mixed, timed), seeded shuffle. UMD (window + `module.exports`) so tests and School Box can reuse it. |
| `bank-content.js` | Seed content: original sample questions (JAMB English, Maths, Physics, Chemistry, Biology; some WAEC/NECO), a comprehension passage, one diagram (inline SVG data URI), theory items with marking points. Sample papers tagged `kind: "sample"`. |
| `frequency.js` | `GradePathFrequency`: per-topic counts across years/exams, recency, hot badge, topic × year heat strip, repeat/near-repeat grouping (normalized token Jaccard), cross-exam topics, priority list = frequency score × weakness. |
| `cbt.js` | `GradePathCBT`: session model (4 subjects, 120 min), countdown that charges at most 15 s for time away (refresh, power cut), answer/flag/navigate, autosave via storage adapter, resume, auto-submit on expiry, scoring (each subject scaled to 100 → /400), safe calculator expression evaluator (no `eval`). |
| `cbt-ui.js` | `#cbt` page: subject picker, question grid, calculator, keyboard A–D / N / P / S, timer, submit, results breakdown. |
| `library-ui.js` | `#library` page: browse by exam/year/subject/topic, hot topics + heat strip, priority list, start a practice set in CBT engine. |
| `cbt.css` | Styles for CBT and library using existing tokens. |
| `migrations/drafts/004_question_bank.{up,down}.sql` | **Draft** cloud schema (passages, questions). Outside `migrations/postgres` so nobody applies it by accident. |
| `test/bank.test.mjs`, `test/frequency.test.mjs`, `test/cbt.test.mjs`, `test/landing-mini-gpa.test.mjs` | Logic tests. |

## Changed files

- `index.html`: hero copy ("Pass your exam or hit your CGPA target."), hero mini-GPA, sticky mobile CTA, practice/CBT section, "More tools" grid replacing History/Engineering sections, new `#cbt` and `#library` pages + nav links, script tags.
- `landing.css` / `tokens.css`: mobile hero order/spacing, no text entrance animation, brighter red text token, sticky CTA, more-tools grid.
- `landing.js`: mini-GPA wiring; low-res canvas on small screens.
- `core.js`: `miniGpa(rows, scale)` pure helper.
- `package.json` / CI: `npm run lint` (syntax check; the repo had no linter).
- `app.js`: register routes. `scripts/build.mjs`, `sw.js`: new assets.

## Schema (question)

```
id, exam?: JAMB|WAEC|NECO, subject, topic, objective, difficulty: 1-3,
type: objective|theory|practical, stem, passageId?, image? {src, alt},
options: string[] (objective), answer: index (objective),
explanation, modelAnswer?, markingPoints?: [{point, marks}],
review: {status: draft|reviewed|retired, reviewer?, date?},
source: {kind: original|sample|licensed, exam?, year?, paper?, licence?}
```
`sourceLabel`: original → "GradePath original"; sample → "GradePath sample paper (not an official exam)"; licensed → "JAMB 2019 · Paper 1".

## Tests
Scoring (/400 scaling, unanswered, partial subjects), timer (countdown, capped gaps, expiry → auto-submit), autosave/resume round-trip and corrupt-save recovery, keyboard mapping, calculator parser, schema validation, set builders, frequency counts/recency/hot/heat/repeat/cross-exam/priority, mini GPA.

## Decisions needed (not guessed)
1. Roadmap Phase 1 says "500 JAMB questions"; brief says seed samples only. I seeded 49 originals. Who authors/licenses the 500?
2. Roadmap names Drizzle; repo uses raw SQL + `pg`/`node:sqlite`. Adopt Drizzle now (new dependency) or in Phase 3?
3. Frequency engine has no real data until licensed papers exist. The demo uses clearly labelled sample papers. OK to show it publicly, or hide behind a flag until licensed data lands?
4. Full KaTeX (~280 KB JS+CSS+fonts) vs the small built-in math renderer.
