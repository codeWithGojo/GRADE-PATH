# School management on this computer

**School management** is the button at the top right of School Box for Windows. It opens the school straight away: no sign-in and no internet.
It is the same school software as GradePath online, with its own Postgres database kept in a folder on that computer.

## How it works
- `school-box/src/school-here.js` starts `server.mjs` on `127.0.0.1` with a PGlite database, applies any new migrations, and uses the same restricted role and row-level security as online.
- `school-box/desktop/school-process.mjs` runs it in a process of its own, so a long report can't slow an exam. `school-records.js` starts, copies and stops it.
- The first press makes the school and its owner. The name comes from **Settings, School name**, or from the box's badge or link, or is "My school" until it is changed.
- The window gets a session made for that run. Other programs and browsers get "sign in" and there is no password that works. Nothing is opened to the Wi-Fi.
- Staff are added directly, by email address, with no invite. The address only identifies them.

## Who can see it
Anyone who can open School Box on that computer sees everything, including salaries. The owner asked for no sign-in (25 Dec 2026). Lock Windows when you leave the computer.

## Copies
- After changes, a copy is made every 10 minutes and when the window closes, in `%APPDATA%\GradePath School Box\school-records\copies` (the newest 10).
- **Backups** puts a copy in the chosen folder as well, as `gradepath-school-….tar.gz`. **Put school records back** opens one, and keeps the records it replaces.
- Copies aren't encrypted. Keep the USB drive safe.

## What it leaves out
Admissions from the public form, parent accounts, messages and announcements, students' own logins, JAMB practice for students, plans, and School Box linking need GradePath online.
These records don't sync with GradePath online. If the school moves online later, students and staff can be carried over with Import and export; moving everything needs its own piece of work.

## Plans
Nothing here is tied to a paid plan or a student limit. Whether it should be is the owner's decision.

## Checks
`school-box/test/school-here.test.js`, and `school-window.test.js` with `SCHOOL_BOX_E2E=1` (`SCHOOL_BOX_EXE` points it at a packaged app). `copy-shared` opens a trial school before packaging, and so does the packaged app's own check.
