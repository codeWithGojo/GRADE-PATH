# Release plan: migration 024 (private memberships and accounts)

It adds rules, small lookup functions and two indexes. It changes no rows. Each further step needs the owner's yes.

1. **Rehearse. Done 24 Dec 2026**, results below.
2. **Back up. Done:** `pre-010-20261223` deleted at the owner's request (it held the same 2 accounts and no schools); `pre-024-20261224` (`br-raspy-hill-bgc58knl`) made and
   compared with production: identical accounts, sign-ins, staff and row counts.
3. **Apply. Done 24 Dec 2026**, results below.
4. **Merge. Done 24 Dec 2026:** `main` is `39a1952`, with the same files as the tested branch.
5. **Check. Done**, results below, except the owner's real sign-in and Super Admin's Health page.

The order of 3 and 4 only affects Health's version check: no server code depends on 024.

**Way back:** `024_membership_privacy.down.sql`. It loses nothing.

## Live (24 Dec 2026)

- On the merged code before the push: 361 site tests, lint, build, and the JAMB, Super Admin and pages browser scripts passed. All 9 browser scripts had passed on the same files on the branch.
- Vercel reports both deployments of `39a1952` completed.
- Website: 5 pages, `/api/status` and `/api/announcements` answer 200; 86 of 87 files match the build, the other is `sw.js`. The offline worker works.
- In a real browser on the live site, the My school page wasn't redrawn when the connection came back. A school mock itself was only tested on this PC, because school accounts are off.
- Super Admin: opens on its sign-in with no errors, and serves the new files. Made-up sign-ins are refused on both sites.
- Not checked: a real sign-in, and that Health shows 24.

## Production (24 Dec 2026)

- Applied in one transaction with the rehearsed statements, no errors. All 10 fingerprints match the files at 024.
- The 2 accounts, 2 sign-ins and the Super Admin record are unchanged to the last field. No schools.
- As the app's own login, read only: sign-in finds both accounts, a stranger sees none, GradePath staff see both.
- Live site, before the merge: 5 pages, `/api/status` and `/api/announcements` answer; made-up sign-ins are refused normally on both sites.
- Not checked: a real sign-in. Before the merge, Super Admin's Health page expected 23.

## Rehearsal results (24 Dec 2026)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), now at 024. Production was only read during the rehearsal.

- Before: production, the copy and a database built from the files had the same 10 fingerprints. After: all 10 match the files at 024. Every account, school, membership and student unchanged.
- As the app's own login: an owner and a bursar see their 5 colleagues. Suspended staff, former staff and another school's owner see only themselves, and a stranger sees nobody.
- The outsiders tried to join as owner, admin, parent and student: all refused. Nobody changed or deleted an account from inside a school. The school never looked "new" to them.
- A hidden account isn't mistaken for a deleted one. Sign-up, account settings, making a new school and GradePath staff's view work.
- With 20,000 accounts and 2,000 linked students: signing in 0.1 ms, a colleague 0.2 ms, 105 staff 0.5 ms, a student 1.2 ms.
- The undo restored the structure at 023 exactly, accounts unchanged. That run was cancelled, so the copy stays at 024.

**Not tested:** the site itself running against Neon with 024, and many people at once.
