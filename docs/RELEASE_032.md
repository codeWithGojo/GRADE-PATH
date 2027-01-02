# Releasing migration 032 (stand-ins, deadlines, reminders and reports for approvals)

**In production since 2 Jan 2027.** It adds two tables and five columns, replaces three functions, and changes no existing row. Guide: `docs/APPROVAL_TIMING.md`.

1. **Rehearse on a Neon copy. Done 2 Jan 2027**, results below.
2. WAEC practice first. **Done 2 Jan 2027:** its migration 031 is in production and pull request 35 is merged. This branch carries the same two 031 files, because the runner refuses gaps. Next: bring `main` into this branch and test again.
3. Back up and apply. **Done 2 Jan 2027, with the owner's yes:** the old backup `pre-026-20261224` was deleted to make room, and `pre-032-20270102` (`br-silent-shadow-bgd2jkaq`) was made and matched production in every row of all 160 tables. 032 then went in as one transaction, MD5 checked. All 11 fingerprints match the rehearsal and no existing row changed.
4. Merge and deploy, with the owner's yes. The code needs 032, so the database goes first; the older code works with 032 applied. Super Admin's Health page should then show 32.
5. Set `CRON_SECRET` on the website, or automatic reminders don't run.

**Undo:** `032_approval_timing.down.sql`, after putting the older code back. Stand-ins, deadlines and who stood in for whom are lost; requests, approvals and money are not.

**Number:** written as 031, renumbered when WAEC's 031 went live first.

## Rehearsal results (2 Jan 2027)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), because no new copy could be made. Production was only read.

- **What ran:** the committed files, checked by MD5 on the copy (up `28fa5ab4`, down `598cbbe8`), each in one transaction with a 5 second lock limit. WAEC's 031 (`1e8c3e3b`) went first, to match production.
- **Before:** production, the copy and a database built from the files had the same 11 fingerprints at 031. **After:** the copy's 11 match the files at 032. All rows in the 152 older tables compared are unchanged.
- **As the app's own login,** 31 actions, all as wanted. Worked: naming a stand-in, the stand-in taking a turn with both names kept (a forged name was overwritten), due dates over a weekend, ending it, the absent person deciding again.
  Refused: a bursar setting the deadline or naming themself, the owner taking the place, another school's owner, a suspended stand-in, 91 days, starting yesterday, a second stand-in, longer dates, deleting, the same authority twice,
  the asker, moving a due date, and deciding after it ended. The other school saw nothing.
- **Undo:** with a half-approved request, it kept the request and its approval, and the right person finished it. On the clean copy it put back all 11 fingerprints at 031. 032 then applied again, and all 11 match.
- **Left behind:** no rows or helper items. The copy was at 030 and is now at 031, like production.
- **Production after the rehearsal:** version 31, the same 11 fingerprints, 2 accounts, no schools.
- **Not checked:** the app itself running against the copy, and speed on Neon.
