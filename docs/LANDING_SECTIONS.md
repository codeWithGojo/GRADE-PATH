# Landing page section map

The public landing page lives in `index.html` between `LANDING PAGE` and `END LANDING PAGE`.
Each section is self-contained:

- **Markup**: wrapped in `<!-- ===== SECTION START: id ===== -->` / `<!-- ===== SECTION END: id ===== -->`.
- **Styles**: one block in `landing.css` headed `/* ---------- id ---------- */`, in page order.
- **Behaviour**: only the sections listed below use `landing.js`, and each hook is keyed by a data attribute, so removing a section never breaks another.

Copy stays in the HTML (not a JavaScript data file) so search engines and link previews can read it without running scripts.

| # | id | Purpose | Background | JS hooks |
|---|----|---------|------------|----------|
| 1 | `lp-hero` | "Pass the exam. Know your grade.", two buttons, a sample student's dashboard and a mock on a phone, four facts | Navy | `[data-magnetic]` |
| 2 | `lp-paths` | Three doors: secondary school, university, a school or parent (not open yet) | Paper | `[data-enter]` |
| 3 | `lp-exams` | BECE, WAEC, NECO, JAMB | White | `[data-enter]`, `[data-open-exam]` |
| 4 | `lp-practice` | The JAMB mock | Navy | none |
| 5 | `lp-more` | Free study tools | Paper | `#lp-pal-status` reads `/api/status` |
| 6 | `lp-grades` | CGPA, with a live GPA to try | Navy | `#lp-mini-gpa` (uses `GradePathCore.miniGpa`) |
| 7 | `lp-schools` | What schools will get, marked as not open yet | White | none |
| 8 | `lp-apps` | GradePath Student, School Box (needs a code), phones | Navy | none; see `docs/DOWNLOADS.md` |
| 9 | `lp-faq` | Questions people ask | Paper | none (`<details>`) |
| 10 | `lp-start` | Last call to action | Blue | `[data-magnetic]`, `[data-create-account]` |
| — | `.lp-sticky-cta` | Phone-only button, shown once the hero's scrolls away | — | `body.lp-cta-gone` set in `landing.js` |
| 11 | `lp-footer` | Product, learning, official resources, account links | Navy | `[data-lp-top]` |

## When schools can sign up
The owner chose on 26 December 2026 to lead with students until then. The page doesn't change by itself when school accounts are switched on. Change by hand:
the third door in `lp-paths`, `lp-schools`, the School Box card in `lp-apps`, "Can my school use GradePath?" in `lp-faq`, and the School Box notice on the For schools page (`#schools`). The earlier school-first page, with
its sections on results, fees and parents, is `index.html` at commit `6160fe9`; its pictures are still in `brand/site`.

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
