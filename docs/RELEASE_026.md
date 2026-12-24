# Release plan: migration 026 (Document Centre), with search and the new design

What it adds and its limits: `docs/DOCUMENT_CENTRE.md`, `docs/SEARCH.md`, `docs/DESIGN.md`.

1. **Rehearse on a Neon copy. Done 24 Dec 2026**, results below.
2. **Back up. Done 24 Dec 2026:** `pre-014-20261223` deleted at the owner's request; `pre-026-20261224` (`br-holy-poetry-bgzhglow`) made from production just before the update. Its version, accounts and permissions matched production.
3. **Apply. Done 24 Dec 2026**, results below.
4. **Merge and deploy. Done 24 Dec 2026:** `main` = `28bfd57`; both Vercel deployments succeeded.
5. **Check** the live sites. **Done**, results below.

Each step needs the owner's yes. **Way back:** `026_documents.down.sql`. It deletes every issued document and template, and nothing else.

## Live sites after the merge (24 Dec 2026)

- Before the push, on the merged code: 405 tests, lint, build and all 14 browser scripts passed.
- 83 of 84 live files match the build here. The other is `sw.js`, which differs only in its cache name.
- Search opens a study note; seven pages fit a 360 px phone; School Box and Super Admin open on sign-in; made-up sign-ins are refused; the Document Centre and search addresses ask for sign-in; no page errors; a visited page opens offline.
- **Once, minutes after the deployment, the Search button stayed hidden** for 20 seconds. It showed in the next 14 fresh loads. The cause was not found; a shared file failing to arrive would do it, since search steps aside on purpose then.
- **Fault found:** on phones the red University/Secondary highlight was 36 px tall in a 48 px button. Fixed on `fix/phone-switch-highlight` with a check that fails on the old code; live since 24 Dec 2026 (`main` = `d36e566`), where the highlight and button now measure the same on a phone and a computer. Search showed on all 11 loads after that deployment.
- Not checked: a real sign-in, and Health showing 26.

## Production (24 Dec 2026)

- Applied in one transaction, no errors. All 11 fingerprints match the files at 026.
- 2 accounts, no schools, no documents. The accounts and the old permissions are unchanged.
- As the app's own login, read only: a made-up user sees no documents, templates or accounts, and may not issue anything.
- Live sites, still on the old code: 7 pages, `/api/status` and `/api/announcements` answer 200; Super Admin opens on its sign-in. Made-up sign-ins are refused normally on both.
- Not checked: a real sign-in. Until the merge, Super Admin's Health page expects 25 and the database is at 26.

## Rehearsal results (24 Dec 2026)

On `rehearse-014-015-20261223` (`br-fancy-water-bgwn5q47`), now at 026. Production was only read during the rehearsal.

- Before: production, the copy and the files had the same 11 fingerprints. After: all 11 match the files at 026. Accounts, students, bills, payments and old permissions were unchanged.
- As the app's own login: an owner issued, shared, replaced and withdrew documents, and a bursar issued a fee statement.
- A student and an accepted parent saw only that student's shared documents. They saw nothing before sharing.
- These saw nothing: a stranger, another school's owner, suspended staff, a parent who was invited but had not accepted, a suspended parent, and GradePath's own staff.
- 17 attempts to cheat failed, among them editing or deleting an issued document, issuing one about oneself or in another person's name, a bursar issuing a transcript,
  a student issuing their own, using a number twice, and bringing back a withdrawn one.
- Speed: 2,000 transcripts written in 3.3 s; the newest 50 opened in 3 ms.
- The undo, run with a document present, restored 025 exactly with the other records unchanged. That run was cancelled, so the copy stays at 026.

**Not tested:** the site itself running against Neon with 026, and two people issuing at the same moment on Neon.

**Left on the copy:** made-up people whose ids start `rh3-` (3 accounts, 2 students, 1 parent). The test documents were not kept.

## Fingerprints at 026

| Kind | Count | Fingerprint |
|---|---|---|
| app grant | 152 | 8e7457c12423d9ea79be2264016bcbf7 |
| column | 1384 | 7f0c918e6b5e756e0bac2ad161e50025 |
| column grant | 1018 | 9c940c94c01bdd3fa0f976d494404881 |
| constraint | 1099 | a143bd6e4c1424632c4efa1c56ff7cec |
| function | 123 | 351998397fdc2b5a57c98a42ddda7120 |
| index | 427 | 590d5e894db5da2bc67472e0d0568517 |
| plan | 8 | 3bb67c30b56571d065a9c899a29f42c6 |
| policy | 487 | 449e0a42a997eb2d9d361f955a9b32d9 |
| security | 152 | f3ce3a9a25518812bce6234ddefa2737 |
| trigger | 51 | 8ab5dad27f1e67822ea22dde7ddb99d9 |
| view | 1 | 73185df72f849c5a12f2d797c18afe0b |
