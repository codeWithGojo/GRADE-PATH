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
| 6 | Several filled buttons on one page (Grades 5, Study Room 4) | No clear next step | Fix |
| 7 | Badges on nearly everything: 86 in the Question library, all saying the same few things | Real warnings are lost | Fix |
| 8 | Empty places say it three times ("No terms yet" at 38 px, a sentence, a dashed box) | Looks like data; pushes real content down | Fix |
| 9 | Long lists shown whole: project ideas 11,000 px, stories 34,000 px, library 8,000 px | Endless scrolling, slow on a phone | Fix |
| 10 | Intros that repeat the title; the "not official questions" note twice on the mock page | Reading before doing | Fix |
| 11 | Filters and tabs are forgotten on refresh in the library, notes and formulas | Start again after every reload | Fix where missing |
| 12 | School setup shows "On" beside every "Switch off" button; the plan page says "Free" twice | Same fact twice | Fix |

## Page by page
| Page | Finding | Done |
|---|---|---|
