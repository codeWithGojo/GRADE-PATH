# Release plan: migration 029 ("under review" for new schools)

What it adds and its limits: `docs/SUPER_ADMIN.md`, "Under review".

1. **Rehearse on a Neon copy. Done 24 Dec 2026**, results below.
2. **Back up. Done 24 Dec 2026:** `pre-024-20261224` deleted at the owner's request (it held the same 2 accounts and no schools, at version 23); `pre-029-20261224` (`br-lucky-hat-bgobj42j`) made from production just before the update. Its version, accounts and permissions matched production.
3. **Apply. Done 24 Dec 2026:** `029_school_review.up.sql` to production, in one transaction. Results below. The database steps the live code uses to approve, refuse, send again, suspend and reopen a school work with 029 in place.
4. **Merge and deploy**, only after step 3: the new code reads the new columns.
5. **Check** the live sites.

Each step needs the owner's yes. **Way back:** put the old code back first, then `029_school_review.down.sql`. Schools under review go back to waiting. No school is lost, opened or refused.

## Production (24 Dec 2026)

- Applied in one transaction that would have cancelled itself unless all 10 fingerprints matched the files at 028 before and at 029 after. They did. 2 accounts, no schools; accounts and permissions unchanged.
- Live sites, still on the old code: four pages, `/api/status` and `/api/announcements` answer 200; Super Admin answers 200; made-up sign-ins are refused normally on both.
- Not checked: a real sign-in. Until the merge, Super Admin's Health page expects 28 and the database is at 29.

## Rehearsal results (24 Dec 2026)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), now at 029. Production was only read: version 28, 2 accounts, no schools.

- Before: all 10 fingerprints matched the files at 028. After: all 10 match the files at 029.
- As the app's own login: a new school sent in as already open, with a review date, was still set to waiting with no review. GradePath could start a review.
- The school's owner was refused every change to the review or status. An owner from another school and a stranger changed nothing.
- Ending a review without clearing the checker, and naming a checker on an open school, were refused.
- Deleting the checker's account left the school under review with nobody's name on it, ready for someone else.
- The undo, run with a school left under review, put it back to waiting and restored all 10 fingerprints at 028. After setting that school back to open, the school rows were exactly as before. 029 was then applied again, and all 10 match.
- The made-up school and account were undone. The copy's 11 made-up people, 2 schools and 33 students are still there.
- Not checked: the app itself running against the copy, and speed.
