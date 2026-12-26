# Design rules

One set of rules for GradePath Student, the parent page, School Box online and the teacher pages. The owner's list and the seven design pictures (24 Dec 2026) are the source.
`test/design.test.mjs` fails when a stylesheet leaves the scales or a text colour gets too faint. `scripts/e2e-design.mjs` checks the behaviour in a browser.

## The scales (`tokens.css`)
- **Space:** 4, 8, 12, 16, 24, 32, 48, 64, 96. Nothing in between.
- **Corners:** 2, 4, 8, 12, 16, or fully round for pills and dots.
- **Text:** one typeface, Inter, in weights 400, 500 and 600. The public home page keeps its display face for headings, and formulas keep a serif so symbols stay clear.
- **Colour:** neutral, with one accent. blue on the study site and in School management, teal in Super Admin; a school's own colour marks its badge and open page. Green, amber, red and blue are kept for meaning: done, look at this, wrong, for information. A button that takes something away is red.
- **Waiting:** a page draws grey shapes of what is coming if it takes more than 150 ms (`skeleton()` and `waiting()` in `workspace-kit.js`, looks in `feedback.css`).
- **Answers:** every save says it worked or why it didn't, beside its button. If that line is out of sight, the same words come up as a small message (`follow()`, `toast()`).
- **Contacts:** phone numbers and emails are links (`phone()`, `email()`, `reach()`).
- **Contrast:** at least 4.5 to 1 for text, light and dark. A state is always also written, never only coloured.
- **Motion:** 100 to 320 ms, and none for people who ask their device for less. One file decides it: `docs/MOTION.md`.

## How screens behave
- One main button per screen. In an exam it is Next, and Submit on the last question.
- Each School Box page shows its menu group above the title.
- Fields that search a list sit in one row on a PC (`form({ filter: true })`). Things used now and then are folded away (`more`).
- What is wrong is written beside the field, when they leave it or press the button.
- Leaving a School Box page with something typed and not saved asks first.
- A page that takes more than a moment shows grey bars in the shape of what is coming.
- Lists of records sort by column (`table(..., { sort: true })`) and keep their headings in view on a PC. Reports and anything in a set order don't sort.
- Registers are one tap a person; Save stays at the bottom of a phone.
- Buttons and fields are at least 48 px tall under a finger.

## Not done
- Columns can't be resized, and there are no right-click menus or drag and drop.
- Questions such as "Remove this?" use the browser's own box. It works with a keyboard and a screen reader, but it doesn't look like GradePath.
- Super Admin uses the same scales only where it shares these stylesheets; its screens were not redesigned.
- Nobody outside the project has tried the new design. About five real users (a bursar, a teacher, a student, a parent, a principal) should.
