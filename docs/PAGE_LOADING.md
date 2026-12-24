# How the pages load

Built on `feat/phase-18-faster-loading`, 24 Dec 2026. No database change. Live since 24 Dec 2026 (`main` = `e881aab`).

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

## Live site (24 Dec 2026)
- On the merged code: 446 site tests, lint, build, the 23-page smoke check and 4 browser scripts passed. The school app script first stopped with `ERR_NETWORK_IO_SUSPENDED`, which the browser reports when the PC sleeps; run alone it passed twice.
- GitHub shows both Vercel deployments succeeded. All 25 site files and 3 Super Admin files compared match the build (`sw.js` apart from its cache name).
- From this PC, one visit each: Practice ready after 1.5 s (16.6 s before the release). Home ready after 6.7 s (14.1 s before), of which 3.7 s was waiting for the server's first reply. The connection varies, so these are not a like-for-like test. By then 8 to 10 files, 350 KB, had come; before it was 72 files, 695 KB.
- Eight pages open at 360 px with no page errors and nothing too wide. History shows its 53 stories, the text font arrives, and Formulas, Practice and the home page open offline once the offline copy is saved (about 12 s into a first visit).
- Made-up sign-ins are refused on both sites. Not checked: a real sign-in.

## Limits
- The table is simulated. Not yet timed on a real phone.
- Losing `app-tools.js` now loses all of those tools until a refresh, where before one lost file lost one tool.
- The website build inside School Box and GradePath Student changes when their installers are next built.
