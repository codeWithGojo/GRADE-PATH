# Landing page section map

The public landing page lives in `index.html` between `LANDING PAGE` and `END LANDING PAGE`.
Each section is self-contained:

- **Markup**: wrapped in `<!-- ===== SECTION START: id ===== -->` / `<!-- ===== SECTION END: id ===== -->`.
- **Styles**: one block in `landing.css` headed `/* ---------- id ---------- */`, in page order.
- **Behaviour**: only the sections listed below use `landing.js`, and each hook is keyed by a data attribute, so removing a section never breaks another.

Copy stays in the HTML (not a JavaScript data file) so search engines and link previews can read it without running scripts.

| # | id | Purpose | Background | JS hooks |
|---|----|---------|------------|----------|
| 1 | `lp-hero` | Promise ("Pass your exam or hit your CGPA target."), CTA, live mini GPA calculator, illustration, fact chips. Text is never animated; only the illustration is. | Black | `#lp-mini-gpa` (uses `GradePathCore.miniGpa`), `#study-art` canvas (1x on phones), `[data-magnetic]` |
| 2 | `lp-paths` | University vs Secondary orientation; buttons set the mode | Paper | `[data-enter]` |
| 2b | `lp-demos` | Links to the public example dashboards, `/demo/student` and `/demo/parent` | Paper | none |
| 3 | `lp-grades` | GPA/CGPA, preview, targets; preview reproduces the built-in sample (4.33) | Black | `[data-enter]` |
| 4 | `lp-practice` | JAMB CBT mock pitch and a static preview of the exam screen | Black | links to `#cbt`, `#library` |
| 5 | `lp-study` | Study Room → suggestions → weekly plan → calendar | Paper | none |
| 6 | `lp-more` | "More tools" grid: Study Pal (live status), Formula library, History, Coding Lab, calendar, mistake notebook | Black | `#lp-pal-status` reads `/api/status` |
| 7 | `lp-start` | Three steps and final CTA | Red | `[data-magnetic]` |
| — | `.lp-sticky-cta` | Phone-only fixed "Open workspace" button, shown once the hero CTA scrolls away | — | `body.lp-cta-gone` set in `landing.js` |
| 8 | `lp-footer` | Product, learning, official resources, account links | Black | `[data-lp-top]` |

Header (`lp-header`) links use `data-lp-scroll="<section id>"`. Remove the matching link if you remove a section.

## Rules for editing

- **Replace a section**: swap the markup between its START/END comments and its block in `landing.css`. Keep the `lp-section` class and a unique `id`.
- **Reorder**: move the markup block. Backgrounds are set per section, so check the black/paper rhythm still alternates.
- **Remove**: delete the markup, its CSS block and any header link that points to it.
- **Add**: copy an existing section of the same background as a template. Add `data-reveal` to elements that should fade in.
- **Keep claims true**: numbers on this page are counts of real content. Update them when `catalog.js` or `learn-content.js` changes. Don't add user counts, outcomes or endorsements.
- Don't use `href="#something"` for in-page links. Hash URLs are app routes; use `data-lp-scroll`.

Pricing (Phase 2) slots in between `lp-more` and `lp-start`.
