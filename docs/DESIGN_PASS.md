# Design pass (25 Dec 2026)

The owner asked for every design bug to be found and fixed in GradePath and School Box, anything confusing changed, the Impeccable and Taste skills applied,
and a Settings button in both. Neither skill is installed here; their public guidance (`pbakaus/impeccable`, `Leonxlnx/taste-skill`) was read and followed where it
fits a working product. Nothing from them was installed or run.

## How it was checked
A script opened every page at 360, 768 and 1280 px, pressed its tabs and opened its folded parts, and listed controls closer than 8 px, boxes closer than 12 px, headings
without room above, cut or spilling text, overlaps, uneven rows and small touch targets. Every screen was also looked at.

| | Before | After |
|---|---|---|
| Study site | 25 | 1 |
| School Box online, student and parent pages | 19 | 1 |

The one left is the hidden "Skip to content" link, which is meant to be off the screen. The counts are from full runs, except three last fixes measured again on their own pages.

## Changed
- **Space:** buttons, fields, subject boxes and lists are further apart, on the scale in `docs/DESIGN.md`. Words in buttons without a box line up with the text around them.
- **Settings:** a window on the study site (appearance, what you study, account, backups) and a page in School Box online (appearance, own menu, notifications, the school's settings, account). It replaces the "Dark" button. "Same as this device" is new.
- **Phones:** University or Secondary moved from the top of every page into Menu and Settings, which gives back about 55 px. Back to top shows only while scrolling up. Wide lists show a soft edge where there is more.
- **Misleading words:** "Free workspace" is "Sign in" or "Your account". "Left school", which looked like a status, is "Mark as left". The second, different streak on the overview is now a count of finished tasks. "Revision reminders" is "Download this week as a calendar file". Study Pal says at the top that it can't answer yet. The mock-day booking is hidden until bookings open. Arrows that suggested leaving the site are gone. Dates put the day first.
- **Dead end closed:** while school accounts are off, `/school` says so. It used to offer a sign-in that led nowhere.
- Secondary students see WAEC, NECO and JAMB resources in Study Room, not university computing courses. Staff appear by name, not email. Labels that only repeated a heading are gone.

## Limits
- Date boxes show month first when the browser is set to US English. Only the browser's language changes that.
- The public home page, the example dashboards and Super Admin's screens were not redesigned.
- No real users and no screen reader yet.
