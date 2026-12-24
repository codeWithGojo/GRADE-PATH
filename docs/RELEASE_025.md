# Release plan: migration 025 (school accounting)

What it adds and its limits: `docs/ACCOUNTING.md`.

1. **Rehearse on a Neon copy. Done 24 Dec 2026,** except two people at once (below).
2. **Back up production.** Neon is at its 10-branch limit, so an old backup has to go first. The owner chooses which. Never `rehearse-010-013-20261223`.
3. **Apply 025 to production,** in one transaction, then compare fingerprints with the list below.
4. **Merge and deploy.** Database first; either order works (each site version was tested against the other database version).

Each step needs the owner's yes. **Way back:** `025_accounting.down.sql`. It deletes the books, journals and closed periods only.

## Rehearsal results (24 Dec 2026)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), now at 025. Production was only read, and stays at 024.

- Before: production, the copy and the files had the same 10 fingerprints. After: all 11 (the new one covers the view) match the files at 025.
- As the app's own login, an owner opened the books over existing bills. The books agreed with the records, then and after a payment, other income,
  a journal, a closed period, a late payment and a cancelled bill. The late payment counted on the first open day and kept its real date.
- 12 attempts to cheat were refused: editing, deleting or adding to entries, an unbalanced entry even with the internal switch on, opening twice, and
  closing, opening or reading without the permission. A bookkeeper couldn't approve their own journal. Nothing closes while a journal waits.
- The bursar, another school's owner, a stranger and GradePath's own staff saw no entries.
- Speed: 2,000 bills written into the books in 1.2 s, the self-check over them 4 ms, one payment 6 ms.
- The undo restored 024 exactly, money records unchanged. That run was cancelled, so the copy stays at 025.

**Not tested:** two people recording at the same moment (the Neon connector runs one request at a time; it needs a second, signed-in SQL page),
and the site itself running against Neon with 025.

**Left on the copy:** made-up records in the made-up school "Rehearsal Two" (6 students, 4 bills, 2 payments, open books; ids start `rh2-`).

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
