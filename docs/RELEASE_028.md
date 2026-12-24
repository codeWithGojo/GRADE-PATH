# Release plan: migration 028 (staff notification and Today choices)

What it adds and its limits: `docs/STAFF_CHOICES.md`.

1. **Rehearse on a Neon copy. Done 24 Dec 2026**, results below.
2. **Back up. Done 24 Dec 2026:** `pre-020-20261224` deleted at the owner's request (it held the same 2 accounts, at version 19); `pre-028-20261224` (`br-wandering-bread-bgr16lco`) made from production just before the update. Its version, accounts and permissions matched production.
3. **Apply. Done 24 Dec 2026**, results below. `028_staff_choices.up.sql` to production, in one transaction. The code now live works before and after it: 028 adds a table and allows two more kinds of notice.
4. **Merge and deploy. Done 24 Dec 2026** (`main` = `e9d93fe`).
5. **Check. Done 24 Dec 2026**, results below.

Each step needs the owner's yes. **Way back:** put the old code back first, then `028_staff_choices.down.sql`. It removes everyone's choices and the notices about approvals. The requests and decisions stay.

## Live sites (24 Dec 2026)

- On the merged code: 441 site tests, lint, build and 4 browser scripts (notices, Super Admin, pages, Approval Centre) passed.
- GitHub shows both Vercel deployments succeeded. The three Super Admin files compared match the build, and so do 95 of 96 site files. `sw.js` differs; in the last release only its cache name did, and it wasn't compared line by line this time.
- Signed-out visitors are refused the new notices and choices addresses. A made-up sign-in is refused on both sites.
- Eight pages open at 360 px with no page errors and nothing too wide. School Box and Super Admin show their sign-in.
- The home page didn't finish loading within 30 s in two runs, and took 24 s in a third. This PC's connection was slow: github.com took 30 s too. The home page's own HTML came in 2 to 3 s. Worth another look on a normal connection.
- Not checked: a real sign-in, the new pages signed in, a real email, speed on Neon.

## Before the merge: production (24 Dec 2026)

- Applied in one transaction, no errors. All 10 fingerprints matched the files at 027 before, and match them at 028 after. 2 accounts, no schools; accounts and permissions unchanged.
- As the app's own login, read only: a made-up user sees no choices and no notices, and the app can't delete choices.
- Live sites, still on the old code: four pages, `/api/status` and `/api/announcements` answer 200; Super Admin answers 200; a made-up sign-in is refused normally on the main site.
- Not checked: a real sign-in. Until the merge, Super Admin's Health page expects 27 and the database is at 28.

## Rehearsal results (24 Dec 2026)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), now at 028. Production was only read: version 27, 2 accounts, no schools, no notices.

- Before: all 10 fingerprints matched the files at 027. After: all 10 match the files at 028.
- As the app's own login: an owner saved and changed their own choices. An administrator, a bursar, suspended staff, another school's owner and a stranger saw none of it and changed nothing. Adding a row for someone else, or at a school where they don't work, was refused. So was deleting.
- Unknown kinds, and email for a kind that is off, were refused.
- Of three notices waiting for email, only the one its owner had asked for stayed to be sent. The owner's list left out the kind they had turned off.
- The undo restored all 10 fingerprints at 027. 028 was then applied again, and all 10 match.
- The test rows were undone. The copy's 11 made-up people, 2 schools and 33 students are still there, with no choices or notices left.
- Not checked: the app itself running against the copy, and speed.
