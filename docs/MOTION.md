# How GradePath moves

GradePath uses **Motion**, the plain JavaScript edition of Framer Motion by the same makers. Framer Motion itself only works inside React,
and GradePath is not a React app. `motion-lib.js` holds the three parts used, `animate`, `stagger` and `spring` (14 KB).
After updating the `motion` package, run `node scripts/motion-lib.mjs`.

| What | How | Where |
|---|---|---|
| Changing page | The old page fades up and away (140 ms) while the new one rises 8 px into place (260 ms). This does the work of AnimatePresence | `motion-ui.js`: `leave`, `page` |
| Cards on a page | One after another, 40 ms apart, up to 12, only those on the screen. This is staggerChildren | `motion-ui.js`: `group` |
| Ways in ("Who are you here for?", study tools, exams, apps) | Grow from 96% to full size | `motion-ui.js`: `DOORS` |
| Menus | Student site on a phone: a panel slides up and back down. School management on a phone: the top bar unfolds and folds back | `feedback.css`, `unfold` |
| Dialogs and messages | Come up and go back down | `feedback.css`, `close` |
| Buttons and cards under a mouse | Buttons press to 97%. Cards that lead somewhere lift 2 px and grow 1%. Cards that only hold things stay still | `feedback.css` |

School Box (staff page, exam page, control panel, `/school`) also uses:

| What | How | Where |
|---|---|---|
| The light beside the open page | One element that is moved at once, then seen to travel on a spring from wherever it is. This is `layoutId` | `glide` |
| Figures | Each digit turns over to the new value. The words are right from the first moment | `roll` |
| Charts | Bars fill from their start, without a bounce, so they never pass the true value | `grow` |
| Seats, marks, the QR code, a submitted paper | Spring up from 60% | `pop` |
| Table rows | Come in one after another when a page opens, never on a refresh | `rows` |

The control panel loads Motion through `desktop/motion-load.js`, because the shared files sit in a different place once installed. The starting window
allows no scripts, so its movement is in `splash.css`.

## Rules

- The page is switched first and animated after. No code waits for an animation, so `GP.go()` still works at once.
- Only opacity, transform and clip-path change, so nothing is pushed about.
- With "reduce motion" on, or if the library fails to load, everything simply appears.
- The first page a visitor opens is not animated: it should be readable at once.
- An exam paper is never animated, nor is its progress bar. Its clock is running.
- In the live room the list never moves. A seat changes only when its student does.
- New pages need nothing: pages, tabs and cards with the usual classes are picked up. New kinds of card go in `CARDS` or `DOORS`.

## Checking

`node scripts/motion-check.mjs` watches a real browser frame by frame: smoothness, layout shift, leftovers, hurried clicks and reduced motion.
`school-box/test/motion-screens.test.js` watches the menu light and the hall map. `test/motion.test.mjs` covers the rules without a browser.
