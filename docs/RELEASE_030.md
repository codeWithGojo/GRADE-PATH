# Releasing migration 030 (approval limits)

**In production since 27 Dec 2026; the code went live the same day.** It adds two tables and four columns and replaces two functions; it changes no existing request.

1. **Rehearse on a Neon copy. Done 27 Dec 2026**, results below.
2. **Back up and apply. Done 27 Dec 2026**, results below. Backup: `pre-030-20261227` (`br-nameless-resonance-bg1f0htn`). `pre-025-20261224` was deleted at the owner's request to make room; it held the same 2 accounts and no schools, at version 24. The website already running keeps working: with no limits set, the old way of approving still passes.
3. **Merge and deploy. Done 27 Dec 2026** (pull request 34, `bbec455`). Vercel reports both sites deployed. The student site's joined script and style files match a build of the merged code, a made-up sign-in is refused (401), and the new limits address refuses anyone signed out (401). Left for the owner: that Super Admin's Health page shows 30.

**Undo:** `030_approval_limits.down.sql`, after putting the older code back. It refuses while a request sent under a limit still waits, because anyone could then approve it. Limits and the record of
earlier steps are lost; requests and money are not.

**Number:** `feat/phase-27-nigeria-discovered` also has a 030. The migration runner refuses gaps, so this one couldn't be 031. That branch must renumber before it merges.

## Production (27 Dec 2026)

- All 7 checks on pull request 34 passed first, including Android and iPhone.
- The backup matched production in all 153 tables before the update.
- Applied in one transaction that would have cancelled itself unless the script's MD5, the version, all 11 fingerprints at 029 and at 030, and the older tables' data were as expected. They were.
- Afterwards: version 30, 2 accounts, no schools, no limits. The app's own login reads the new tables.
- The live student site, still on the old code, answers 200 on its home, school, practice and download pages, `/api/status` and `/api/announcements`.
- Not checked: a real sign-in.

## Rehearsal results (27 Dec 2026)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), now at 030. No new copy was made: the project is at its branch limit. Production was only read.

- **What ran:** the two files of this branch, checked by MD5 on the copy (up `7ad9df22`, down `d3147490`), each in one transaction.
- **Before:** production, the copy and a database built from the files had the same 11 fingerprints at 029. **After:** all 11 match the files at 030. No existing row changed except the new permission.
- **As the app's own login, no limits set:** a request was approved by one person exactly as the live code does it.
- **With a limit:** 60,000 asked for after 100,000 counted as 160,000 and needed the bursar, then the owner. It finished in that order.
- **Refused:** the bursar or another school's owner setting a limit; a limit naming a role that can't approve; the clerk approving their own request; the bursar skipping the owner, moving the step, wiping the steps,
  signing as the owner or taking both steps; another school's owner signing; the owner approving their own request. The other school and a stranger saw no limits.
- **Undo:** refused while a limited request waited. Once decided, it restored all 11 fingerprints at 029 and kept all three requests. 030 was then applied again, and all 11 match.
- **Cleaned up:** the made-up requests, role and accounting entries were deleted; every older table matches what it held before.
- **Production afterwards:** version 29, the same 11 fingerprints, 2 accounts, no schools.
- **Not checked:** the app itself running against the copy, speed on Neon, and two people approving at the same moment there (tested on the test database only).
