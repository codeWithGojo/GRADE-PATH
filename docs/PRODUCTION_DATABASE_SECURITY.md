# Production database security

What protects school and student data in Postgres, what is enforced where, and what is still trusted to the app.

## Layers

| Layer | Mechanism | Where |
|---|---|---|
| Transport | TLS required for any non-local host; `sslmode=require` in `pg` 8.23 = verify-full (chain + host name). `uselibpqcompat=true` is only accepted with `verify-full`. | `server/postgres.mjs` `assertSafeConnection` |
| Runtime identity | `gradepath_app`: no superuser, no BYPASSRLS, owns nothing, member of nothing. The app refuses a role that is or can become a BYPASSRLS/superuser role, or that owns the tables. | `009`, `server/tenancy.mjs` `checkRole` |
| Privileges | DML on app tables only. No UPDATE/DELETE on `audit_log`, `guardian_access_log`, `exam_results`; read-only `schema_migrations`; no CREATE in the schema; no TRUNCATE. | `009` |
| Tenant isolation | Forced RLS on all 26 tables carrying `school_id` (test fails the build if one is missed). Permissive policy: `school_id = app.school_id` (or platform). | `004`–`008`, `test/rls-security.test.mjs` |
| Role inside a school | RESTRICTIVE write policies: school structure + result locks = active owner/admin; scores = owner/admin or the active teacher assigned to that class+subject; report comments = owner/admin or the student's form teacher; announcements = staff. | `009` |
| Integrity | `(school_id, id)` composite foreign keys (no cross-school references), check constraints, locked-results trigger, school status changeable only by platform. | `005`–`007` |
| Context hygiene | Tenant settings and timeouts via `set_config(..., true)` = transaction-local; they vanish at COMMIT/ROLLBACK, so pooled connections never carry them. | `server/tenancy.mjs` |

## Tenant context

`withContext` sets `app.user_id`, `app.school_id`, `app.platform`, `app.credential_hash` inside each transaction.
Values come from the server: the session's user, a school id that passed `inSchool` (active membership in an active
school), a credential hash of a token the caller holds, or `asPlatform` (users.role = 'admin', checked in the same
transaction). A school id from a request body is never trusted as proof: `inSchool` checks membership first, and since
009 the database also checks the membership for every write to academic records.

## Roles and what the database enforces

| Actor | Reads (DB) | Writes (DB) | Extra app rules |
|---|---|---|---|
| Platform staff | all schools | all | `asPlatform` checks `users.role` |
| Owner / admin | own school | own school | — |
| Teacher | own school | scores for assigned class+subject; form comments for own form class; announcements | subject/form-teacher read rules in `academics.mjs` |
| Parent / guardian | own guardian rows + links without school context; school rows only inside a guardian transaction | none of the academic tables | only active, consented links; only published results; access logged |
| School Box | its school after the secret's hash matches | results insert-only, batches, device heartbeat | revoked device / suspended school refused |
| No context | nothing | nothing | — |

## Residual risks (accepted, documented)

1. **Reads inside a school are school-level in the database.** A teacher or parent transaction could read any row of
   that school if app code had a bug. Report cards need the whole class's scores for positions, so a per-row read
   policy needs a different read model (e.g. SECURITY DEFINER report functions). Mitigation today: all reads go
   through `inSchool` / `withChild` checks; tests cover them.
2. **Tenant context is set by the app.** Postgres trusts `app.*` settings on the `gradepath_app` connection. SQL
   injection would let an attacker set them. Mitigation: all SQL is parameterised (Drizzle `sql` templates and
   bound `?` values); no string-built SQL with user input.
3. `gradepath_owner` has BYPASSRLS (Neon default). It must never be in a runtime `DATABASE_URL`.
4. Core individual-student tables (`users`, `sessions`, `payments`, …) have no RLS; they are per-user and accessed
   only by server code with bound user ids. Unchanged from before.

## Passwords and secrets

| Secret | Storage | Notes |
|---|---|---|
| Passwords | Argon2id PHC string (m=19456 KiB, t=2, p=1, 16-byte random salt), `node:crypto` built-in | Old scrypt (N=2^15) hashes still verify and are rehashed on next sign-in. Unknown emails take the same time (decoy hash) and get the same message. |
| Session tokens | SHA-256 of a 32-byte random token; HttpOnly, SameSite=Lax, Secure on HTTPS; 14 days | Logout deletes the row; password change deletes all sessions. |
| Email verify / reset tokens | SHA-256 digest, expiry, single use (`auth_tokens`) | |
| Staff and guardian invites | SHA-256 digest, expiry, revocable, email-bound | |
| School Box link codes / secrets | SHA-256 digest; code one-time with expiry; secret 32 random bytes, shown once; revocable | Box stores its secret encrypted locally. |
| Database password | Vercel encrypted env only | Never in git, docs or logs. |

Login is rate-limited (`rate_limits` table, `server.mjs`). Errors returned to users are generic; database errors are
not echoed.

## Tests (run with `npm test`, as `gradepath_app` on PGlite)

`test/rls-security.test.mjs`: least-privilege role and full RLS coverage, missing context, cross-school
SELECT/INSERT/UPDATE/DELETE, forged school id, teacher scope, removed membership, parents, form-teacher comments,
locks, context leakage, background jobs. `test/credentials.test.mjs`: Argon2id, scrypt upgrade, enumeration, TLS.
The same cases were repeated on real Neon (staging) — see `docs/PRODUCTION_VERIFICATION_REPORT.md`.
