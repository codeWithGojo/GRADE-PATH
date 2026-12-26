# Screen audit (26 Dec 2026)

72 screens were opened with the same made-up data at 1440, 1280, 1024, 768 and 390 px and looked at. "Fix" means done on `feat/phase-30-simplify`.

**Who it is for.** A university student working out a CGPA; a secondary student getting ready for WAEC, NECO or JAMB; a school's staff keeping records; a parent reading results.
**The journeys that matter.** Enter grades and see a CGPA. Start a mock. Read a topic. Take a register, enter scores, record a fee.

## What is good and stays
One spacing, corner and weight scale, enforced by a test. Clear text contrast. School management: small titles, one panel a page, plain tables, one skeleton per page shape.
No screen is wider than its window at any of the five sizes.

## Problems, most important first
| # | Problem | What it does to people | Decision |
|---|---|---|---|
| 1 | Titles are 54 px on every study page, but 24 px in School management. With the intro they take a fifth of a laptop screen | The task starts halfway down | Fix, shared |
| 2 | Course and subject rows are boxes inside a box, four fields in a square | Two courses fill a laptop screen; Calculate is below it | Fix, shared |
| 3 | Overview says the exam date twice and "behind" twice, repeats the menu as "Your study tools", and offers a sample semester to people with real grades | The CGPA, the thing they came for, is fourth down | Fix |
| 4 | Two dark banners (Overview, Account) hold a title and nothing else; Account says who it is for twice | Decoration above the task | Fix |
| 5 | Study Pal shows a robot, four prompts and a question box when it can't answer | People type a question and then find out | Fix |
| 6 | Several filled buttons on one page (Grades 3, Study Room 2, more in folds) | No clear next step | Fix |
| 7 | Badges on nearly everything: 86 in the Question library, all saying the same few things | Real warnings are lost | Fix |
| 8 | Empty places say it three times ("No terms yet" at 38 px, a sentence, a dashed box) | Looks like data; pushes real content down | Fix |
| 9 | Long lists shown whole: project ideas 11,000 px, stories 34,000 px, library 8,000 px | Endless scrolling, slow on a phone | Fix |
| 10 | Intros that repeat the title; the "not official questions" note twice on the mock page | Reading before doing | Fix |
| 11 | Filters and tabs are forgotten on refresh in the library, notes and formulas | Start again after every reload | Fix where missing |
| 12 | School setup shows "On" beside every "Switch off" button; the plan page says "Free" twice | Same fact twice | Fix |

## Page by page
| Page | Finding | Done |
|---|---|---|
| Overview | Result fourth on the page; exam date and "behind" shown twice; menu repeated; 28-day grid of mostly empty squares | Result first, everything once. "Start here" and the sample only until there is a result. Grid removed: the streak and weekly goal already say it |
| My courses | "Your institution" explained twice; tab lost on refresh | One line; the open tab is in the address |
| Grades & targets | Two courses filled a screen; three filled buttons; the same GPA asked twice with a slider first; blue Delete | One line a course; one filled button; the slider sits under the box it moves; Delete is red everywhere |
| School results | Card repeating the menu; card explaining the average; two filled buttons | Both cards gone, the "not official" note kept as one line |
| Exam preparation | Page and menu had different names; a sentence at 38 px where a number goes; four subjects over two screens | Same name; number only when there is one; one line a subject |
| Study Room | Links repeating the menu; two filled buttons | Links gone; one filled button |
| Study calendar | Intro repeated the title | Removed |
| JAMB CBT mock | "Not official" note written twice | Once, under both kinds of mock. The exam screen itself is unchanged: it copies the real one |
| Question library | 86 badges; "Hot topic" on every row of the "Frequently tested" list; only the first 40 questions could ever be seen; two dead buttons; filters lost on refresh | Plain words; 12 at a time with Show more, to the last one; buttons appear when they can work; filters in the address |
| Practice | "Submit answers" | "Mark my answers" |
| AI Testing Lab | Four-sentence intro; sparkle on the code title | One line; sparkle gone |
| AI Study Pal | Robot, prompts and a box that can't answer | One notice with two ways on. All of it returns when answering is switched on; a saved conversation still shows |
| Study notes | Intro listed what notes are | Only the cram sheet tip |
| Nigerian History | 75 px two-colour title; six label explanations before the first story; 34,000 px | Normal title; labels explained in a fold; 10 stories at a time; era and region in the address. "Draft" warning kept |
| Formula library | Intro; 13,700 px a subject | Intro gone. Length needs a decision (below) |
| Account | Dark banner, ornament, "Your account" twice, gradient profile | Plain heading and form, lined up with every other page |
| Schools, Download, Parents, My institution, Apply, Exam hall, CBT centres | Long intros on the first two | Shortened. The rest were already plain |
| School management (32 pages) | Already the calmest part. "On" beside "Switch off"; "Free" twice; bold help text; only the word Open opened a row | Fixed, in the shared table where possible |
| Super Admin | Its own sizes and weights; the menu item went bolder when chosen, moving its text | Same sizes and weights as the rest |
| Home page, demos | Marketing pages, not tasks | Left alone |

## Shared parts changed
`page-heading`, `empty`, `course` rows, `clickButton` (red for Delete, Remove, Discard), `Kit.table` (whole row opens), `Kit.tabs` (can tell the address), new `GP.showSome` (long lists) and `GP.choose`/`GP.chosen` (address).

## Accessibility faults found on the way and fixed
Main buttons in dark mode dropped to 3.99 contrast under the mouse. The Search button and the school badge had a hidden name that didn't match their words. A label sat on an element that can't have one.

## Needs a design decision
1. Formula library: one long page a subject. It suits printing and find-in-page; an index would suit phones.
2. AI Study Pal is in the menu although it can't answer yet.
3. Study Room holds four jobs (courses, plan, materials, notes) on one page.
4. The browser's own box still asks "Are you sure?".
