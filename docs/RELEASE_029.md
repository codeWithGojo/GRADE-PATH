# Release plan: migration 029 ("under review" for new schools)

What it adds and its limits: `docs/SUPER_ADMIN.md`, "Under review".

1. **Rehearse on a Neon copy. Done 24 Dec 2026**, results below.
2. **Back up.** The project is at its limit of 10 branches, so one old backup has to go first. Suggested: `pre-024-20261224` (`br-raspy-hill-bgc58knl`), the oldest backup made before an update. Never `rehearse-010-013-20261223`. Then make `pre-029-<date>` from production and compare it.
3. **Apply** `029_school_review.up.sql` to production, in one transaction. The database steps the live code uses to approve, refuse, send again, suspend and reopen a school work with 029 in place.
4. **Merge and deploy**, only after step 3: the new code reads the new columns.
5. **Check** the live sites.

Each step needs the owner's yes. **Way back:** put the old code back first, then `029_school_review.down.sql`. Schools under review go back to waiting. No school is lost, opened or refused.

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
