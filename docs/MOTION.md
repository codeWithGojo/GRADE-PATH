# How GradePath moves

GradePath uses **Motion**, the plain JavaScript edition of Framer Motion by the same makers. Framer Motion itself only works inside React,
and GradePath is not a React app. `motion-lib.js` holds the two parts used, `animate` and `stagger` (10 KB, about 4 KB when sent).
After updating the `motion` package, run `node scripts/motion-lib.mjs`.

| What | How | Where |
|---|---|---|
| Changing page | The old page fades up and away (140 ms) while the new one rises 8 px into place (260 ms). This does the work of AnimatePresence | `motion-ui.js`: `leave`, `page` |
| Cards on a page | One after another, 40 ms apart, up to 12, only those on the screen. This is staggerChildren | `motion-ui.js`: `group` |
| Ways in ("Who are you here for?", study tools, exams, apps) | Grow from 96% to full size | `motion-ui.js`: `DOORS` |
| Menus | Student site on a phone: a panel slides up and back down. School management on a phone: the top bar unfolds and folds back | `feedback.css`, `unfold` |
| Dialogs and messages | Come up and go back down | `feedback.css`, `close` |
| Buttons and cards under a mouse | Buttons press to 97%. Cards that lead somewhere lift 2 px and grow 1%. Cards that only hold things stay still | `feedback.css` |

## Rules

- The page is switched first and animated after. No code waits for an animation, so `GP.go()` still works at once.
- Only opacity, transform and clip-path change, so nothing is pushed about.
- With "reduce motion" on, or if the library fails to load, everything simply appears.
- The first page a visitor opens is not animated: it should be readable at once.
- An exam paper is never animated. Its clock is running.
- New pages need nothing: pages, tabs and cards with the usual classes are picked up. New kinds of card go in `CARDS` or `DOORS`.

## Checking

`node scripts/motion-check.mjs` watches a real browser frame by frame: smoothness, layout shift, leftovers, hurried clicks and reduced motion.
`test/motion.test.mjs` covers the rules without a browser.
