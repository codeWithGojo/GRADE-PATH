# Release plan: migration 028 (staff notification and Today choices)

What it adds and its limits: `docs/STAFF_CHOICES.md`.

1. **Rehearse on a Neon copy. Done 24 Dec 2026**, results below.
2. **Back up.** The project is at its limit of 10 branches, so one old backup has to go first. Suggested: `pre-020-20261224` (`br-small-king-bgesog7b`), the oldest backup made before an update. Never `rehearse-010-013-20261223`. Then make `pre-028-<date>` from production and compare it.
3. **Apply** `028_staff_choices.up.sql` to production, in one transaction. The code now live works before and after it: 028 adds a table and allows two more kinds of notice.
4. **Merge and deploy**, only after step 3: the new code reads the new table.
5. **Check** the live sites.

Each step needs the owner's yes. **Way back:** put the old code back first, then `028_staff_choices.down.sql`. It removes everyone's choices and the notices about approvals. The requests and decisions stay.

## Rehearsal results (24 Dec 2026)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), now at 028. Production was only read: version 27, 2 accounts, no schools, no notices.

- Before: all 10 fingerprints matched the files at 027. After: all 10 match the files at 028.
- As the app's own login: an owner saved and changed their own choices. An administrator, a bursar, suspended staff, another school's owner and a stranger saw none of it and changed nothing. Adding a row for someone else, or at a school where they don't work, was refused. So was deleting.
- Unknown kinds, and email for a kind that is off, were refused.
- Of three notices waiting for email, only the one its owner had asked for stayed to be sent. The owner's list left out the kind they had turned off.
- The undo restored all 10 fingerprints at 027. 028 was then applied again, and all 10 match.
- The test rows were undone. The copy's 11 made-up people, 2 schools and 33 students are still there, with no choices or notices left.
- Not checked: the app itself running against the copy, and speed.
