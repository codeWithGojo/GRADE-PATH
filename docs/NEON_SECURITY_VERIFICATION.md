# Neon security verification

Attack tests ran on disposable data only: the `staging` branch (21 Dec) and PGlite with the same migrations (every test run).
Production was checked by catalog only (22 Dec).

| Scenario | Expected | Result | Where |
|---|---|---|---|
| Unauthenticated API call | 401 | Pass | `test/school-api.test.mjs` |
| No tenant context | 0 rows | Pass | staging, `test/rls-security.test.mjs` |
| Valid tenant | own rows only | Pass | staging, PGlite |
| Cross-school read, update, delete | 0 rows | Pass | staging, PGlite |
| Cross-school insert | rejected (42501) | Pass | staging, PGlite |
| Forged school context | 0 updates | Pass | staging |
| Teacher outside own class or subject | rejected | Pass | staging, PGlite |
| Parent writing school records | rejected | Pass | staging, PGlite |
| Non-platform user calling platform routes | refused | Pass | `test/platform.test.mjs` |
| App role editing the audit log | permission denied | Pass | staging, PGlite |
| Cross-organisation, centre ↔ school, centre ↔ centre | own rows only | Pass | PGlite only (`test/institutions.test.mjs`, `test/centres.test.mjs`, `test/rls-security.test.mjs`). Not on Neon: migrations 010–012 are not applied there. |

## Password security

Argon2id for online accounts, with scrypt accepted once and then upgraded (`test/credentials.test.mjs`). Reset, session and
invite tokens are random and stored as SHA-256 digests. School Box PINs use scrypt with an eight-try lockout.

## Limits of this evidence

Attack tests were not run on production, because that needs a grant production should not have. No load or external
penetration test has been done.
