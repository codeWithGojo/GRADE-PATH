# Releasing migration 031 (WAEC practice)

**Rehearsed, not in production.** It adds five tables (`waec_questions`, `waec_question_versions`, `waec_attempts`, `waec_marks`, `waec_flags`) and changes nothing that exists.

1. **Rehearse on a Neon copy. Done 2 Jan 2027**, results below.
2. Back up production, then apply, with the owner's yes. The Neon project is at its limit of 10 branches, so a backup branch needs an old one removed first (the owner's choice).
3. Merge and deploy the code (pull request 35), which expects version 31. Check `/api/health` and that Super Admin shows 31.

**Undo:** `031_waec.down.sql`, after putting the older code back. It deletes every WAEC question, saved paper, mark and report. Nothing else is touched.

## Rehearsal results (2 Jan 2027)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), because no new copy could be made. Production was only read.

- **What ran:** the committed files, checked by MD5 on the copy (up `1e8c3e3b`, down `208b7a04`), with a 5 second lock limit.
- **Before:** production, the copy and a database built from the files had the same 8 fingerprints at 030. **After:** the copy's 8 match the files at 031. All rows in the 154 older tables are unchanged.
- **As the app's own login:** saving, reading published questions, reporting and deleting an account work. Saving a paper or report twice keeps one. Deleting the account removed its papers, marks and reports.
- **Refused:** approving or publishing without a named reviewer and date, a year on a made question, a past question without a year, a level or percent out of range, a paper for nobody, history for no question, and the app dropping a table.
- **Undo:** with a published question saved, it put back all 8 fingerprints at 030 and every older row. 031 then applied again without errors.
- **Left behind:** nothing. The copy is at 030, as it was found.
- **Production afterwards:** version 30, 155 tables, 2 accounts, no schools.
- **Not checked:** the app itself running against the copy, and speed on Neon.

**When comparing fingerprints:** measure in a new transaction (the scripts set the search path, which changes how names print), and remove carriage returns from function bodies when the files were checked out on Windows.
