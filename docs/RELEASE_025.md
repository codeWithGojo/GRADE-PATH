# Release plan: migration 025 (school accounting)

What it adds and its limits: `docs/ACCOUNTING.md`.

1. **Rehearse on a Neon copy. Done 24 Dec 2026.**
2. **Back up. Done 24 Dec 2026:** `pre-009-20261221` deleted at the owner's request; `pre-025-20261224` (`br-flat-wind-bgpa9q0w`) made from production just before the update.
3. **Apply. Done 24 Dec 2026**, results below.
4. **Merge and deploy. Done 24 Dec 2026:** `main` is `a5b51dd`, with the same files as the tested branch.
5. **Check. Done**, results below, except the owner's real sign-in and Super Admin's Health page.

Each step needs the owner's yes. **Way back:** `025_accounting.down.sql`. It deletes the books, journals and closed periods only.

## Live (24 Dec 2026)

- On the merged code before the push: 372 site tests, lint, build and all 10 browser scripts passed.
- Vercel reports both deployments of `a5b51dd` completed.
- Website: 8 pages, `/api/status` and `/api/announcements` answer 200; every top-level file matches the build apart from line endings and the version stamp in `sw.js`.
  The offline worker installs in 8 s and the site then opens with no connection. The books can't be read signed out (401).
- Super Admin opens on its sign-in. Made-up sign-ins are refused on both sites.
- A few connections from the owner's PC to Vercel were dropped during the checks; the same addresses answered on the next try.
- Not checked: a real sign-in, that Health shows 25, and the Accounting page on the live site (school accounts are off; it was tested on this PC).

## Production (24 Dec 2026)

- Before: all 10 fingerprints matched the files at 024. Applied in one transaction, no errors. After: all 11 match the files at 025.
- 2 accounts, no schools, no books, as before.
- As the app's own login, read only: no books or entries are visible, and a made-up user sees no accounts.
- Live sites, still on the old code: the website's main pages, `/api/status` and `/api/announcements` answer; Super Admin opens on its sign-in. Made-up sign-ins are refused normally on both.
- Not checked: a real sign-in, and the backup's contents (Neon reports it ready). Before the merge, Super Admin's Health page expected 24.

## Rehearsal results (24 Dec 2026)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), now at 025. Production was only read during the rehearsal.

- Before: production, the copy and the files had the same 10 fingerprints. After: all 11 (the new one covers the view) match the files at 025.
- As the app's own login, an owner opened the books over existing bills. The books agreed with the records, then and after a payment, other income,
  a journal, a closed period, a late payment and a cancelled bill. The late payment counted on the first open day and kept its real date.
- 12 attempts to cheat were refused: editing, deleting or adding to entries, an unbalanced entry even with the internal switch on, opening twice, and
  closing, opening or reading without the permission. A bookkeeper couldn't approve their own journal. Nothing closes while a journal waits.
- The bursar, another school's owner, a stranger and GradePath's own staff saw no entries.
- Speed: 2,000 bills written into the books in 1.2 s, the self-check over them 4 ms, one payment 6 ms.
- The undo restored 024 exactly, money records unchanged. That run was cancelled, so the copy stays at 025.

### Two people at once

Two real connections: Neon's SQL page held one change unfinished while the connector made the other.

| Unfinished | Meanwhile | Result |
|---|---|---|
| a payment | another payment | went straight through |
| a payment | the owner closes the period | the close waited 39 s; the payment counted inside the closed period |
| the owner closing the period | a payment dated in that period | waited 34 s; counted on the first open day, real date kept |
| a payment | the owner opens the books | the opening waited 29 s; the payment counted once |
| approving a journal | the same journal approved again | waited 19 s; the second changed nothing; one entry |

After each race in "Rehearsal Two" the books agreed with the records.

**A mismatch, explained.** In "Rehearsal One" the self-check shows fees owed of -100,000 kobo in the books and 49,900,000 in the records. Its 10 old
test bills were put in by hand with a total and no fee lines, and the books read the lines. The site can't make such a bill (it refuses when there are
no fees), but the database wouldn't stop one: it only checks a bill's total when lines are added. Production has no bills. The self-check caught it.

**Not tested:** the site itself running against Neon with 025; opening the books and the same journal are each raced once, not under load.

**Left on the copy:** made-up records. "Rehearsal Two": 6 students, 4 bills, 5 payments, 1 journal, open books (ids start `rh2-`).
"Rehearsal One": 1 payment and open books (`rh1-c1`).

## Fingerprints at 025

| Kind | Count | Fingerprint |
|---|---|---|
| app grant | 149 | fa1a9f0668fe6c78a337be64f2dca410 |
| column | 1345 | b12006b0394cb1843da1d93c1d88a40d |
| column grant | 1010 | 1c8533c6bdaf4c4e47de13c4af3b2fab |
| constraint | 1060 | a62b1371a2aa060ee24e297d383ac726 |
| function | 121 | 548bce00ea04ce083898d451d9804888 |
| index | 417 | 3fbebb9a9458c14f27205ccd347eccbd |
| plan | 8 | 3bb67c30b56571d065a9c899a29f42c6 |
| policy | 479 | 425489af092373da2d63f609a95bcdc4 |
| security | 149 | 250c49df0019f52ef8f6941f9f65ef7e |
| trigger | 50 | 29d39009247f3d480d96f4d0a80ada2f |
| view | 1 | 73185df72f849c5a12f2d797c18afe0b |
