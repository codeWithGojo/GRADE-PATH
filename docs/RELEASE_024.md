# Release plan: migration 024 (private memberships and accounts)

It adds rules, small lookup functions and two indexes. It changes no rows. Each further step needs the owner's yes.

1. **Rehearse. Done 24 Dec 2026**, results below.
2. **Back up:** a new Neon branch from production, `pre-024-<date>`. The project is at its limit of 10 branches, so one must go first, and the owner chooses which.
3. **Apply** 024 to production in one transaction, as `gradepath_owner`, with a 5 second lock limit. Then compare the fingerprints with the files.
4. **Merge** `feat/phase-8-membership-privacy` into `main`. It also carries the fix that keeps a mock open when a lost connection returns.
5. **Check:** sign-up, a refused made-up sign-in, a real sign-in by the owner, and Super Admin's Health page at 24.

The order of 3 and 4 only affects Health's version check: no server code depends on 024.

**Way back:** `024_membership_privacy.down.sql`. It loses nothing.

## Rehearsal results (24 Dec 2026)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), now at 024. Production was only read and is still at 023.

- Before: production, the copy and a database built from the files had the same 10 fingerprints. After: all 10 match the files at 024. Every account, school, membership and student unchanged.
- As the app's own login: an owner and a bursar see their 5 colleagues. Suspended staff, former staff and another school's owner see only themselves, and a stranger sees nobody.
- The outsiders tried to join as owner, admin, parent and student: all refused. Nobody changed or deleted an account from inside a school. The school never looked "new" to them.
- A hidden account isn't mistaken for a deleted one. Sign-up, account settings, making a new school and GradePath staff's view work.
- With 20,000 accounts and 2,000 linked students: signing in 0.1 ms, a colleague 0.2 ms, 105 staff 0.5 ms, a student 1.2 ms.
- The undo restored the structure at 023 exactly, accounts unchanged. That run was cancelled, so the copy stays at 024.

**Not tested:** the site itself running against Neon with 024, and many people at once.
