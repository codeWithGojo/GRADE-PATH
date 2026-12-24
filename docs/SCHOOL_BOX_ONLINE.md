# School Box online

The app a school's staff use, at `/school`. It has its own page, sign-in, menu and look, and shares the server, accounts and database with the
student site. The For schools page now only explains GradePath and links here. School Box for Windows, which runs exams without internet, is unchanged.

## How it is put together

| File | What it does |
|---|---|
| `school.html` | The page. Marked `noindex`, and not kept for offline use, so records don't stay on a shared computer |
| `school-start.js` | Signing in and out |
| `school-app.js` | The menu, opening one page at a time, the badge, and the two menu editors |
| `school-app.css` | School Box's own colours, matching the Windows app |
| `school-parts.js`, `school-brand.js` | Pieces the student and parent pages use too. `school-brand.js` is a copy of the Windows app's rules; a test keeps them the same |
| `server/look.mjs`, migration 021 | Where the badge and menu are kept |

The staff screens are no longer downloaded by students: eight files moved off the student site.

## Menu

- Pages sit under Home, Students, Teaching, Results, Exams, Finance, Staff, Communication and School. A person sees only what their roles and the
  school's modules allow. Each page has its own address, such as `/school#payroll`, so Back, Refresh and bookmarks work.
- **Edit menu**: anyone can pin the pages they use most. Kept on that device.
- **Badge and menu**: someone who manages settings can leave pages out of everyone's menu and choose the page staff start on. This never gives or takes
  away access, and the page says so. To stop using a part of GradePath, switch its module off in School setup.

## Today

It shows what is waiting for this person, with a link to each: registers, marking, results, admissions, leave, payroll and parents' messages. A new school
also sees what is left to set up. The counts obey the same rules as the pages, so nobody learns of a payroll or a leave request they can't open.

## Badge

A colour, a shape, up to three letters, or the school's own logo. Pictures are redrawn at 256 px or less in the browser, and the server checks that the
file really is a PNG, JPEG or WebP under 100 KB. Staff see the badge in the app and on invoices, payslips and report cards. Students see it on My school
only while the school's plan is active, the same rule as School Box for Windows.

## A change from the plan

The plan said this phase needed no migration. The badge and the menu for everyone need storage, so it has one (021), and JAMB takes 022.

## Try it on this computer

Open `TRY-SCHOOL.cmd` (needs Node.js 24), or run `npm run try-school` and open `http://127.0.0.1:4299`. Choose who to be; go back to that page to change person. The school, "Practice College",
is made up and kept in memory: closing the window ends it. Only this computer can open it, and it has no email, payments or AI. Code: `scripts/try-school.mjs`.

## Checked

`node scripts/e2e-school-app.mjs <folder>` signs in, opens every page, edits the badge and both menus, and checks every page at 360, 768 and 1024 px in
both themes. `test/school-look.test.mjs` covers who may change the look, other schools, false pictures, plans, and what each person's Today counts.

**Not checked:** Neon, screen readers, and a printed page on a real printer.
