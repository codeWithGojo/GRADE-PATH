# Integration test report

Updated per stage. "Passing tests" here means the code works against the databases and flows named; it is **not** a
claim of production readiness. Production has not been migrated or switched on (see each phase doc).

## Stage A: Phase 3 School Box sync (20 Dec 2026, branch `feat/saas-phase-3-school-box-sync`)

### Automated

| Suite | Result | What it covers |
|---|---|---|
| `npm run lint` | 124 files, 0 failed | Syntax of every JS file |
| `npm test` (web) | 131 pass, 0 fail | Includes the suites below |
| `test/devices.test.mjs` | 11 pass | Code issue permissions; register once; client school id ignored; wrong/expired code; invalid secret; accepted / duplicate / conflict / rejected; batch retry; batch id reuse 409; revoke; suspended school (device and staff) and school cannot unsuspend itself; RLS on device tables across schools |
| `test/school-api.test.mjs` | 3 pass | Same flow over HTTP: create school, issue code, register, status, sync, results, history, revoke → 401 `revoked`; CSRF on school routes; 503 when school features are off |
| `test/gateway.test.mjs` | 2 pass | Gateway passes school/device paths and the `Authorization` header; rejects look-alike paths |
| `test/tenancy.test.mjs` | 13 pass | Every migration from 004 on rolls back newest-first and re-applies |
| School Box `npm test` | 52 pass, 5 skipped, 0 fail | Includes `test/cloud-sync.test.js` (5): a real box (SQLite file) against a real GradePath server (HTTP + PGlite): link with encrypted secret, offline exams queue, reconnect uploads, resend after crash counts duplicates, restart keeps link and queue, refused result kept with reason then retried, revoked box stops and can relink |
| `npm run build` | 60 files, 16 pages | Static build |

Skipped: the School Box Electron window test (needs Playwright, not installed on this PC), and Linux/CI-only tests.

### Manual (local, test data only)

- School Box control panel (`desktop/panel.html`) in a browser with a stand-in bridge: wrong code shows the cloud's
  message; linked state shows school, box, last sync, counts, refused result with reason; Retry and Unlink appear.
- Web page on a local server backed by PGlite: signed out → "Sign in"; signed in → create school; Add a School Box shows
  the code once; a real School Box database linked with that code uploaded 2 results, and the page then listed the box
  as linked (version, last upload) and both results.

### Not tested

- Against Neon itself (no Neon branch used); production role and grants.
- The packaged Electron app with `safeStorage` on Windows (the encryption hook is unit-tested with a stand-in).
- Many boxes syncing at once; very large batches on Vercel (function body limit 4.5 MB; batches are ≤100 results).
