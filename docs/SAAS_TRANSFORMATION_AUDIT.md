# GradePath SaaS transformation: Phase 0 audit

Date: 20 December 2026. Branch: `feat/saas-phase-0-audit` (cut from `fix/school-box-native-sqlite` at `e2e70c1`).
Scope: read-only audit of the code as it stands, against the "Master SaaS transformation" brief. No code, schema or
pricing was changed in this phase. Every claim below points at a file; where something was not checked, it says so.

Status words: **exists** (built and covered by tests), **partial** (built but limited), **missing** (not built).

## 1. Summary

GradePath today is two separate products that share question content and nothing else:

1. **The web app** (repo root): a local-first study workspace. Student data lives in the browser (`localStorage`),
   with an optional Node service (`server.mjs`) for accounts, one-blob workspace backup, the AI tutor and
   per-student Paystack subscriptions. Single-user model: there is no concept of a school, class or tenant.
2. **School Box** (`school-box/`): an offline LAN exam server for one school (Express + SQLite + Electron).
   It has staff roles, students, exams and results, and a schema that was *designed* for many schools
   (`school_id` on every table), but each box runs as a single hard-coded school and never talks to the cloud.

The brief's target (multi-tenant school SaaS with RLS, school billing, academics, report cards, parent portal,
sync) is therefore mostly **new work**, not a refactor. The good news: the pieces that are hardest to get right
are already sound (password and PIN hashing, session handling, CSRF origin checks, Paystack verification,
power-cut-safe exam sessions, the shared Drizzle schema). The main risks are in data model and tenancy, which
do not exist yet on the web side.

**Recommendation:** do Phase 1 as a small, additive "tenancy foundation" on Postgres only (schools, memberships,
RLS plumbing, a real migration runner), keep every current student flow untouched, and settle the six owner
decisions in section 9 before any billing or pricing work.

## 2. What exists today

### 2.1 Web app (consumer)

| Area | Status | Where | Notes |
|---|---|---|---|
| Static workspace (CGPA, school results, planner, practice, CBT, library, history, formulas) | exists | `index.html`, `*.js`, `routes.js` (16 routes) | Plain HTML/JS IIFE modules, no framework. Works offline via `sw.js`. |
| Student data storage | exists (browser only) | `core.js` key `gradepath-v2` | Whole workspace is one JSON object in `localStorage`. |
| Accounts (email + password) | exists | `server/store.mjs`, `server.mjs` | scrypt N=32768, timing-safe compare, random 32-byte session tokens stored as SHA-256. |
| Email verify, reset, change, export, delete | exists | `server/account.mjs`, `server.mjs:223-341` | Resend mailer optional. Export and delete cover NDPA access/erasure for a single user. |
| Cloud workspace sync | partial | `server.mjs:347-371` | One JSON blob per user (`workspace_backups`) with optimistic revision check. Not relational. |
| Peer benchmark | partial | `store.mjs:saveBenchmark` | School name is free text, lower-cased. No schools table. |
| AI tutor | partial | `server/ai.mjs` | OpenAI Responses only; server-side quotas per tier and a global daily cap. |
| Student billing (Plus weekly ₦500 / monthly ₦1,000) | partial | `server/billing.mjs`, `server/config.mjs` | Paystack subscriptions per user; test mode only; live gated by `GRADEPATH_ENABLE_LIVE_PAYMENTS`. Prices hard-coded in kobo and checked against the Paystack plan. |
| Free-tier limits (1 mock/week, 3 sets/day) | partial | `quota.js` | **Enforced only in the browser** (`localStorage` log). Easy to bypass; see risk R5. |
| Roles | partial | `users.role` in `('student','admin','educator')` | Only `admin` is used (`/api/admin/allowance`, AI tier). `educator` is never read. |
| "For schools" booking | partial | `schools.js` | Builds a `mailto:` link. `SCHOOL_CONTACT` is empty, so booking is closed. |
| Hosting | exists | `vercel.json`, `api/gateway.mjs` | Static site on Vercel; `/api/*` runs `server.mjs` in a serverless function when `DATABASE_URL` is set. |

### 2.2 School Box

| Area | Status | Where | Notes |
|---|---|---|---|
| Shared schema (SQLite + Postgres) | exists | `school-box/src/schema.js` | ULID ids, `updated_at`/`synced_at`, JSON as text, `school_id` on every table. |
| Staff roles admin / teacher / invigilator | exists | `server.js:72` `ROLES` | Server-side checks on every staff route. Change log in `change_log`. |
| Students, PIN login, login cards, CSV/xlsx import | exists | `exam-service.js`, `import.js` | scrypt PINs; wrong-PIN limit 8 per 10 min (in memory). |
| Exams: JAMB (student-chosen subjects), WAEC objective, term, weekly | exists | `exam-service.js` `TEMPLATES` | Built-in question pack (11 subjects) since `e2e70c1`. |
| Power-cut-safe sessions, pause, extra time, live room | exists | `exam-service.js`, `db.js` (WAL, `synchronous=FULL`) | Hand-tested 20 Dec 2026. |
| Results, CSV export | exists | `server.js`, `admin.js` | No report cards, no CA. |
| Backups to folder/USB, auto-updates | exists | `backups.js`, `updates.js` | |
| `schools` table rows | **missing** | — | Table defined but nothing ever inserts a school. |
| Cloud sync | **missing** | — | `outbox` rows are written on submit (`exam-service.js:396`) but nothing reads or sends them. No cloud endpoint. |
| School identity | **risk** | `server.js:17` | Every box defaults to `schoolId = "school-1"`. Two schools syncing today would collide. |
| Licensing | missing | — | Roadmap asks for a signed offline licence file. |
| Link to GradePath student accounts | missing | — | Box students are separate identities with PINs. |

### 2.3 Tests and checks

- Web: 23 test files under `test/` (`node --test`), `npm run lint` (syntax check only), `npm run build`.
- School Box: 16 test files under `school-box/test/`.
- CI: `.github/workflows/gradepath-ci.yml` runs both suites and the build; three School Box packaging workflows.
- `npm audit --omit=dev` on the web app: 0 vulnerabilities (20 Dec 2026).
- Not covered by tests: the Postgres adapter against a real Postgres, the Vercel gateway end to end, live Paystack.

## 3. Database and migrations

Findings:

1. **Two migration tracks that do not line up.** SQLite migrations live in `server/migrations.mjs` (ids 1, 2, 3, 4=`ai_limits`,
   5=`account_preferences`, table `schema_migrations(id, name, applied)`). Postgres migrations are hand-applied SQL files
   in `migrations/postgres/` (001, 002=`ai_limits`, 003=`account_preferences`, table `schema_migrations(version, applied_at)`).
   The same change has different numbers in each, and Postgres has no runner: someone applies files by hand.
2. **`001_workspace.down.sql` is `DROP SCHEMA gradepath CASCADE`.** A rollback of 001 destroys all data. Fine for
   a first migration, but every new migration must have a narrow down script.
3. **A draft question-bank migration** (`migrations/drafts/004_question_bank.*`) exists and is unapplied. Its number
   clashes with nothing in Postgres but would need renumbering against SQLite.
4. **Web app uses raw SQL** (`node:sqlite` locally, `pg` in the cloud). School Box uses Drizzle. The roadmap says Drizzle
   everywhere. Mixing is workable; switching the web app is a separate decision (section 9).
5. **Postgres concurrency:** `server/postgres.mjs` uses a pool of 4 and every `transaction()` takes one global advisory
   lock (`pg_advisory_xact_lock(418026)`). Correct today, but it serialises all writes across all users and will not
   scale to many schools. Lock per tenant or per user when tenancy lands.
6. **Good base for RLS:** every Postgres query already runs inside a transaction that does `SET LOCAL search_path`.
   Adding `SET LOCAL app.school_id = $1` in the same place is the natural hook for row-level security.

No production schema was read or changed in this audit (no database access was used).

## 4. Authentication, roles and tenancy

- Web sessions: `HttpOnly; SameSite=Lax` cookie, 14 days, Secure on HTTPS. State-changing requests require a matching
  `Origin` (`sameOrigin`). Rate limits per IP and per account (Postgres-backed when hosted). Sound.
- There is **no tenant anywhere in the web data model**. No `schools`, `memberships`, `classes` or `guardians` tables.
  The `role` column is global, not per school. The brief's roles (school owner, admin, teacher, student, parent,
  super admin) need a membership table: `(user_id, school_id, role)`, with super admin kept separate from school roles.
- The current `admin` role is effectively **platform super admin** (it sets AI allowances for everyone). Keep it as
  that and do not reuse it for school admins.
- School Box tokens live in memory (`tokens`, `staffTokens` Maps): a restart signs everyone out. Acceptable on a LAN
  box; not reusable for the cloud.
- The brief's rule "never trust frontend tenant ids" is met by School Box today (school id comes from the server
  process, never from requests). The web app must follow the same pattern: tenant from the membership row of the
  signed-in user, never from the request body.

## 5. Billing

- Paystack integration is careful: HMAC-SHA512 webhook check, server-side verify of every charge, amount/currency/plan
  checks, idempotent `payments` insert, refunds revoke access, grace period. Reusable for school billing.
- It is **per user and per plan code**. School billing (per school, seat counts, invoices, term or monthly cycles)
  needs new tables (`school_subscriptions`, `invoices`, seat usage) and must not reuse the student `payments` table.
- Prices are code constants (`config.mjs`) validated against Paystack plans. The brief's school tiers (Starter ₦15,000 / 100 students,
  Growth ₦30,000 / 300, Professional ₦50,000 / 600, Enterprise custom) **differ from the roadmap** (per-term ₦1,000–2,000 per
  student, or a flat licence tiered by student count) and the billing period is not stated. Not changed: needs the owner (section 9).
- Student purchases ledger from the brief does not exist; `payments` is the closest thing.

## 6. Security and data protection

| # | Finding | Severity | Where |
|---|---|---|---|
| S1 | No tenant isolation exists yet; adding school data to the current schema without RLS would put every school in one table with app-level filters only. | High (future) | schema |
| S2 | Free-tier quotas are client-side only. Paid value can be taken without paying. | Medium | `quota.js` |
| S3 | Postgres migrations are applied by hand; no record of who applied what beyond `schema_migrations`. | Medium | `migrations/postgres` |
| S4 | No audit log on the web side (School Box has `change_log`). School SaaS needs one for staff actions on student records. | Medium | — |
| S5 | Children's data: secondary students are often under 18. NDPA needs a lawful basis, privacy notice and parental consent flow for school-held records. None exists. | High (before schools) | — |
| S6 | Every School Box uses `school-1`; sync would merge schools. | High (before sync) | `school-box/src/server.js:17` |
| S7 | Secrets: none committed (`git ls-files` shows no env, key or pem files); `.env.example` has empty values only. | OK | — |
| S8 | Security headers and CSP are set both in `server.mjs` and `vercel.json`. | OK | — |
| S9 | Error logging is a JSON line to stdout; no alerting. | Low | `server/errors.mjs` |

## 7. Gap analysis against the brief

| Brief module | Today | Gap size |
|---|---|---|
| 1. Multi-tenancy + RLS | none on web; School Box schema ready | Large |
| 2. Roles and permissions | global `role`; School Box staff roles | Medium |
| 3. School management (schools, sessions, terms, classes, subjects, staff, students) | School Box has staff/students only | Large |
| 4. Academics (CA, exams, grading, report cards) | single-student results in the browser; box exam scores | Large |
| 5. CBT extensions | strong in School Box and in browser | Small–medium |
| 6. School Box cloud sync | outbox only | Large |
| 7. School billing | student Paystack only | Medium (owner decisions first) |
| 8. Student purchases ledger | `payments` table | Small–medium |
| 9. Parent portal | none | Large |
| 10. Academic intelligence | frequency engine on sample data | Medium; must wait for real data (no fake analytics) |
| 11. Super-admin dashboard | `/api/admin/allowance` only | Medium |

## 8. Proposed phase plan (for owner approval)

Each phase is its own branch (`feat/saas-phase-N-...`), additive migrations with a narrow down script, all current
tests green, `npm run lint`, `npm test`, `npm run build` after every step. Nothing goes to `main` or production.

- **Phase 1: tenancy foundation (no user-visible change).**
  A Postgres migration runner that reads `migrations/postgres/*.up.sql` in order and records them; renumber the draft.
  New tables: `schools`, `school_memberships(user_id, school_id, role)`, `audit_log`. RLS on new tables using
  `current_setting('app.school_id')` set with `SET LOCAL` inside `runTransaction`. A test that proves a query for school A
  cannot read school B rows on a real Postgres (CI service container). Existing student tables untouched.
- **Phase 2: school management MVP.** Create a school, invite staff, academic sessions/terms, classes, subjects,
  student enrolment (students may exist without a GradePath account). Super-admin view of schools.
- **Phase 3: School Box link.** Give each box a real school id and a device key issued by the cloud; send the outbox
  (results only, idempotent by ULID); show sync status in the box window. Keep exams fully offline.
- **Phase 4: academics.** CA components, grading schemes, term results, report cards (PDF), from box results and manual entry.
- **Phase 5: school billing** once prices and billing period are decided. Paystack test mode only.
- **Phase 6: parent portal** with consent and guardian linking.
- **Phase 7–8: intelligence and super-admin analytics** built only on real recorded data.

## 9. Decisions needed from the owner

1. **School pricing.** The brief's tiers (₦15,000 / ₦30,000 / ₦50,000 by student count) differ from the roadmap's per-term
   per-student pricing. Which applies, and is it per month or per term? (Pricing copy is not changed until you say.)
2. **Which roadmap wins?** The "GradePath product roadmap" doc is the stated source of truth and does not yet include the
   school SaaS modules (academics, parent portal, super admin). Should the roadmap be updated to adopt this brief?
3. **Hosting.** Stay on Vercel serverless + Neon (current), or move the API to a long-running server? RLS and the advisory
   lock design both depend on this.
4. **Drizzle on the web app.** Adopt it for new tables (matching School Box), or keep raw SQL?
5. **Children's data.** Who is the data controller for school records (the school, GradePath, or both), and do you have
   a privacy notice and consent wording for parents? A lawyer familiar with the NDPA should review before real school data.
6. **Order of work.** The roadmap's next steps are School Box sync and licensing (Phase 3 there). Do you want the cloud
   school SaaS first, or the School Box sync first? The plan above assumes tenancy first, because sync needs it.

### Owner answers (20 Dec 2026)

1. **Pricing: both models.** Schools subscribe **monthly** on the tiered school plans. A student enrolled in a school with an
   active subscription gets full access free. A student not in a subscribed school pays individually: **₦1,000 per week**
   (the owner's words). This replaces the ₦500/week Exam Sprint price. Whether the ₦1,000/month plan stays is to be confirmed
   before Phase 5; no pricing copy or Paystack plan is changed until then.
2. **Roadmap:** yes, add this SaaS plan to the roadmap doc.
3. **Hosting:** stay on Vercel + Neon.
4. **Database tool:** Drizzle for new tables on the web app too.
5. **Student data:** the school is the data controller; GradePath processes school records on its behalf. Lawyer review of the
   privacy notice and parent-consent wording before real school data is stored.
6. **Order:** tenancy foundation first, then School Box sync.

Consequence for entitlements: access must be computed on the server from two sources (an active personal plan, or an
active enrolment in a school with an active subscription). This is designed in Phase 1 and built in Phase 5.

## 10. Not checked in this audit

- The live Vercel deployment and Neon database (no access used).
- Live Paystack or OpenAI calls.
- Performance with many concurrent users; the Postgres adapter against a real Postgres.
- Accessibility and real phones.
