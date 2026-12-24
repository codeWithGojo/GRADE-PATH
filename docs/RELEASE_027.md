# Release plan: migration 027 (invites that carry a staff record), with import and export

What it adds and its limits: `docs/IMPORT_EXPORT.md`.

1. **Rehearse on a Neon copy. Done 24 Dec 2026**, results below.
2. **Back up. Done 24 Dec 2026:** `pre-016-20261224` deleted at the owner's request; `pre-027-20261224` (`br-floral-smoke-bg79qik4`) made from production just before the update. Its version, accounts and permissions matched production.
3. **Apply. Done 24 Dec 2026**, results below. `027_invite_details.up.sql` to production, in one transaction. The code now live does not use anything 027 removes, and works before and after it.
4. **Merge and deploy. Done 24 Dec 2026:** `main` = `9ce421c`; both Vercel deployments succeeded.
5. **Check** the live sites. **Done**, results below.

Each step needs the owner's yes. **Way back:** `027_invite_details.down.sql`. It drops the staff details on open invites. The invites still work, and staff records are untouched.

## Live sites after the merge (24 Dec 2026)

- Before the push, on the merged code: 420 tests, lint, build, and the import and pages browser scripts passed. All 15 browser scripts had passed on the same code.
- 93 of 94 live files match the build here. The other is `sw.js`, which differs only in its cache name.
- Eight pages answer 200 and fit a 360 px phone, with no page errors. The live code writes an Excel file and reads it back with `0012` intact.
- The four new addresses refuse a signed-out visitor. Made-up sign-ins are refused on both sites.
- Not checked: a real sign-in, Health showing 27, and the Import and export page itself on the live site, since school accounts are off.

## Production (24 Dec 2026)

- Applied in one transaction, no errors. All 11 fingerprints match the files at 027. 2 accounts, no schools, no invites; accounts and permissions unchanged.
- As the app's own login, read only: a made-up user sees no invites and no staff records.
- Live sites, still on the old code: 7 pages, `/api/status` and `/api/announcements` answer 200; Super Admin answers 200; a made-up sign-in is refused normally on the main site.
- Not checked: a real sign-in. Until the merge, Super Admin's Health page expects 26 and the database is at 27.

## Rehearsal results (24 Dec 2026)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), now at 027. Production was only read during the rehearsal: version 26, no schools, no invites.

- Before: all 11 fingerprints matched the files at 026. After: all 11 match the files at 027. Accounts, staff, students, payments, permissions and memberships are unchanged.
- As the app's own login: an owner invited two people with their details. One joined and got exactly the record the owner wrote. The other joined without the staff number, because it had been taken.
- Only the owner, and the invited person holding the code, could read an invite. A bursar, a stranger, another school's owner, and suspended and former staff saw none.
- The invited person was refused a record before using the code, and one with another job, name, number, phone, start date, campus, extra duties, person or school. They could not edit the invite or their record afterwards.
- Unknown or oversized details were refused.
- The undo file restored all 11 fingerprints exactly and kept an open invite. 027 was then applied again.
- Speed: 500 invites written in 0.11 s; 2,000 students added in 0.10 s and changed in 0.07 s. These are the database steps alone, not the page.
- The tests' made-up people were undone; nothing was left on the copy.
