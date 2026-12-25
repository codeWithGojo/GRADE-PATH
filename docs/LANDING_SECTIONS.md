# Landing page section map

The public landing page lives in `index.html` between `LANDING PAGE` and `END LANDING PAGE`.
Each section is self-contained:

- **Markup**: wrapped in `<!-- ===== SECTION START: id ===== -->` / `<!-- ===== SECTION END: id ===== -->`.
- **Styles**: one block in `landing.css` headed `/* ---------- id ---------- */`, in page order.
- **Behaviour**: only the sections listed below use `landing.js`, and each hook is keyed by a data attribute, so removing a section never breaks another.

Copy stays in the HTML (not a JavaScript data file) so search engines and link previews can read it without running scripts.

| # | id | Purpose | Background | JS hooks |
|---|----|---------|------------|----------|
| 1 | `lp-hero` | "Run the school. Pass the exam.", two buttons, a picture of the app and a parent's phone, four facts | Navy | `[data-magnetic]` |
| 2 | `lp-paths` | Three doors: a school, a student, a parent | Paper | `[data-enter]` |
| 3 | `lp-practice` | CBT exams with no internet | Navy | none |
| 4 | `lp-exams` | BECE, WAEC, NECO, JAMB | Paper | `[data-enter]`, `[data-open-exam]` |
| 5 | `lp-results` | Results and report cards | White | none |
| 6 | `lp-office` | Fees and records | Paper | none |
| 7 | `lp-parents` | What parents see. Says "opening soon" until school accounts are on online | White | none |
| 8 | `lp-grades` | CGPA, with a live GPA to try | Navy | `#lp-mini-gpa` (uses `GradePathCore.miniGpa`) |
| 9 | `lp-more` | Free study tools | Paper | `#lp-pal-status` reads `/api/status` |
| 10 | `lp-apps` | GradePath Student, School Box (needs a code), phones | Navy | none; see `docs/DOWNLOADS.md` |
| 11 | `lp-faq` | Questions people ask | Paper | none (`<details>`) |
| 12 | `lp-start` | Last call to action | Blue | `[data-magnetic]`, `[data-create-account]` |
| — | `.lp-sticky-cta` | Phone-only button, shown once the hero's scrolls away | — | `body.lp-cta-gone` set in `landing.js` |
| 13 | `lp-footer` | Product, learning, official resources, account links | Navy | `[data-lp-top]` |

## Pictures
`brand/site/*.webp` are the real app showing the practice school, whose people are made up. To take them again: `npm run try-school`, then
`node scripts/site-shots.mjs brand/site`. A new file name must also be added to `server.mjs` (`staticFiles`) and `scripts/build.mjs` (`siteFiles`).

## Try it as a visitor
`node scripts/site-testers.mjs [screenshot-folder]` sends seven made-up visitors through the site on a local copy. They use Chromium with each device's size and settings; real Safari and Firefox still need a person.

Header (`lp-header`) links use `data-lp-scroll="<section id>"`. Remove the matching link if you remove a section.

## Rules for editing

- **Replace a section**: swap the markup between its START/END comments and its block in `landing.css`. Keep the `lp-section` class and a unique `id`.
- **Reorder**: move the markup block. Backgrounds are set per section, so check the navy/paper rhythm still alternates.
- **Remove**: delete the markup, its CSS block and any header link that points to it.
- **Add**: copy an existing section of the same background as a template. Add `data-reveal` to elements that should fade in.
- **Keep claims true**: numbers on this page are counts of real content. Update them when `catalog.js` or `learn-content.js` changes. Don't add user counts, outcomes or endorsements.
- Don't use `href="#something"` for in-page links. Hash URLs are app routes; use `data-lp-scroll`.

Pricing slots in between `lp-more` and `lp-start`.
