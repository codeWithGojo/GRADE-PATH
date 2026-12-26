# GradePath design

Two surfaces share the brand but not the density. The **web app** keeps its own tokens in `tokens.css`. **School Box** is a
work tool used under exam pressure, and its system is described here. Source of truth: `school-box/public/theme.css`.

## Direction

**A navy menu, light work surfaces, and one amber light.** Navy, blue and amber are the website's colours, taken from the logo. The amber is the logo's
two lights: it marks the page you are on and the one thing a navy panel asks you to do. Blue marks the main action on light surfaces. A school with its own
look replaces the blue and the light, and its button on navy turns white, so no colour a school picks ever becomes hard to read. Red is kept for errors and
actions that remove something.

- **`.night`** (`theme.css`) turns any element navy and gives everything inside it matching colours, in both themes. It is for the menu, the exam bar, and
  at most one panel on a screen: the one the screen is about ("students writing now", the hall, "Students join here").
- **The hall.** Sign-in pages show an exam hall from above (`hall.js`), and the live room shows the real one: one seat for each student, which fills as they
  answer. A seat's mark and outline say what is happening as well as its colour, and pressing it finds the student in the list below.
- **Exam page on a computer:** the paper on the left; progress and the question numbers on the right. On a phone they follow the question.

## Tokens

| Group | Values |
|---|---|
| Surfaces | `--bg`, `--surface`, `--surface-2`, `--surface-3`. Dark starts at `#0c1522`, not black. Keep `BACKGROUND` in `desktop/main.mjs` the same as `--bg`. |
| Text | `--ink`, `--ink-2`, `--muted` |
| Lines | `--line` divides; `--line-strong` outlines controls (3:1 or better) |
| Meaning | `--good`, `--warn`, `--bad`, `--info`, each with a `-soft` background. Always with a word, never colour alone. |
| Type | System font. 12, 13, 15, 17, 24 and 32 px, and one large figure on the overview. Numbers use tabular figures; PINs and addresses use the mono font. |
| Space | 4, 8, 12, 16, 24, 32, 48 px |
| Radius | 6 small, 10 controls, 16 cards, full for pills |
| Shadow | 1 for cards, 2 for dialogs, toast and the phone menu |
| Motion | 140 ms for feedback, 220 ms for the phone menu, a spring for things that arrive or are pressed. |
| Layers | bar 10, sidebar 20, toast 40; dialogs use the browser's top layer |
| Widths | 560, 860 and 1100 px |

## Rules

- **Theme:** Light, Dark, or Same as this device. `theme.js` runs before the first paint, remembers the choice, and follows the
  system live. The desktop app keeps the panel's choice, so its windows open in the right colour.
- **Icons:** 24 px grid, 1.75 stroke, always beside a label or with an accessible name.
- **Dialogs:** native `<dialog>`. Focus starts on Cancel when the action can't be undone.
- **States:** every table has an empty state with one next step. Errors appear beside the action. A lost connection shows in the bar.
- **Data:** every number comes from the exam database. No samples, trends or activity are invented. The spread chart needs at
  least five papers.
- **Charts:** one measure, one colour, values written out.
- **Secrets:** a new PIN sits in its own element with a Copy button and leaves the page when closed.
- **Motion:** only opacity, transform and clip-path move. `prefers-reduced-motion` turns it off. Live rows and a paper being written never animate. See `docs/MOTION.md`.
- **Student page:** taps of at least 44 px, no theme switch while writing, a selected answer shown by shape as well as tone.
- **CSP:** no inline scripts or styles. Text from files is set as text, never as HTML.

## Checks

`node scripts/check-contrast.mjs` tests 80 colour pairs, on light, dark and navy surfaces, for WCAG AA. `node school-box/scripts/screenshots.mjs` captures every
screen. Results are in `docs/screenshots/school-box/`. A screen-reader session with a person has not been done.

## Sources read

The baseline interface rules from `ibelick/skills` and the motion guidance on `transitions.dev` were read and adapted. Nothing
was installed. The other inspiration sites were not studied in detail.

## Web app: school, student, centre and plan screens

They keep the site's navy, blue and amber tokens and share one toolkit, `workspace-kit.js`, styled by the `ws-` classes in
`styles.css`.

- **One card, tabs by task.** Tabs (the menu in School Box online) follow the person's role and duties. They wrap on desktop and scroll on phones; arrow keys work.
- **Reading first.** Numbers and lists come first. Forms sit closed under the list they change.
- **Actions report back** beside the button, and a button can't be pressed twice while it works.
- **One-time codes** appear once, in large mono type, with Copy.
- **During an exam** the menu, tutor and page heading are hidden. Only the question, clock, save state and question grid remain.
- `node scripts/e2e-institutions.mjs <folder>` and `node scripts/e2e-university.mjs <folder>` run every screen and take the pictures.

## School Box online

`/school` has its own look, taken from School Box for Windows, not from the student site: the navy menu with its light, neutral work surfaces, no display font. The school's colour
appears only on its badge and as the light in the menu. One page shows at a time, its title is the page heading, and the menu becomes a full-screen
list on phones. Rules are in `school-app.css`; the menu order is the `GROUPS` list in `school-app.js`.

## Logo

See `docs/BRAND.md`. The logo has its own navy and amber; the interface colours above are unchanged.
