# How the pages load

Built on `feat/phase-18-faster-loading`, 24 Dec 2026. No database change. Not live yet.

## The problem
Each student page asked for 56 script files and 8 stylesheets one by one, and nothing worked until the last script came.

## What happens now
- `scripts/bundles.mjs` joins the files that `index.html` and `school.html` list between `<!-- bundle: name -->` and `<!-- /bundle -->`. The build and the local server both use it, so tests run what visitors get. Sources stay separate files, in the order the page lists them. To add a script, add its line to the right group and to the public list in `scripts/build.mjs`, `sw.js` and `server.mjs`, as before.
- **`app-start.js`**: menu, results and CGPA, study room, sign-in. It runs as soon as it arrives.
- **`app-tools.js`**: practice, JAMB, notes, school, parent and centre pages.
- **`app-reading.js`**: history stories and formula calculators. `app.js` fetches it when one of those pages opens, or after the rest is ready.
- **Inter** (194 KB, the text font): a first visit shows the device's own font and fetches Inter after the page has loaded. Later visits use it from the start (`appearance.js`).
- An error in one joined script is still reported and doesn't stop the next one. If `app-tools.js` or `app-reading.js` is lost, the page says so; the reading is tried again when its page is opened.
- The offline copy keeps the joined files.

## Measured
A phone-sized first visit with 50 KB a second and 0.3 s delay per request, simulated on this PC, built site before (`main` = `9231cb6`) and after:

| Page | | Page shows | Menu and results work | Page's own content | Downloaded by then |
| --- | --- | --- | --- | --- | --- |
| Home | before | 7.9 s | 10.0 s | | 645 KB |
| | after | 3.6 s | 4.9 s | | 319 KB |
| Practice | before | 8.5 s | 9.8 s | 9.8 s | 645 KB |
| | after | 3.9 s | 5.0 s | 7.0 s | 319 KB |
| Nigerian History | before | 8.6 s | 10.1 s | 10.1 s | 645 KB |
| | after | 3.5 s | 5.3 s | 9.1 s | 411 KB |

School Box online: scripts ready after 3.3 s, was 4.3 s. The font and the long reading still come later, so a whole first visit downloads only a little less than before.

## Limits
- Simulated, not real phones or the live site. Measure again there after release.
- Losing `app-tools.js` now loses all of those tools until a refresh, where before one lost file lost one tool.
- The website build inside School Box and GradePath Student changes when their installers are next built.
