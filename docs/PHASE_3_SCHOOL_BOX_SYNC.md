# Phase 3: School Box identity and cloud sync

Branch `feat/saas-phase-3-school-box-sync`. Builds on Phase 1 tenancy (`docs/TENANCY.md`).

## What it does

1. A school owner or admin signs in on GradePath, opens **For schools → Your school on GradePath**, creates the school
   (once) and clicks **Add a School Box**. GradePath shows a one-time **link code**: 20 characters, 4 groups of 5,
   valid 24 hours, usable once.
2. On the exam computer, the admin types that code into the School Box window's **GradePath cloud** section.
   The box calls `POST /api/device/register`. GradePath returns a **device secret** (shown to the box only, never to a
   person) and the school's name. The box saves the secret encrypted with Windows DPAPI (Electron `safeStorage`).
3. Exams run as before, fully offline. Each submitted result is already written to the box's `outbox` table in the same
   transaction as the score.
4. When the box has internet, it uploads waiting results (`POST /api/device/sync`, up to 100 per batch, 20 batches per
   run). It tries every 5 minutes when idle, soon after new results, and backs off after failures
   (30 s, 1, 2, 4 … up to 30 minutes, with jitter). **Sync now** in the window runs it at once.
5. School staff see uploaded results and each box's status on the same GradePath card. Owners and admins can
   **Remove** a box, which stops it at once.

The school is always decided by the server from the code or the secret. Nothing the box sends can choose or change it.

## Upload rules (idempotent)

Each result's id is the School Box session ULID, which never changes. For each item GradePath answers one of:

| Outcome | Meaning | Box does |
|---|---|---|
| `accepted` | New result stored | Marks it sent |
| `duplicate` | Same id, same content already stored (a resend after a crash or lost reply) | Marks it sent |
| `conflict` | Same id, different content | Marks it sent. GradePath keeps the **first** copy and stores the new one in `sync_conflicts` for staff |
| `rejected` | Invalid (missing name, score out of range, bad id …), with a reason | Keeps it, shows the reason, does not retry until **Retry refused results** |

A whole batch may be resent with the same `batchId`: GradePath returns the first answer's counts and stores nothing
twice. A `batchId` used by a different box is refused (409).

Nothing is deleted on either side by sync. A box that is removed or unlinked keeps all its results and its queue.

## Box states

| State | Cause | Behaviour |
|---|---|---|
| Not linked | No secret | Exams work; results queue |
| Connected | Last call reached GradePath | Uploads on schedule |
| Offline — will retry | Network error or 5xx | Backoff; results queue |
| Removed by school | 401 `revoked` | Stops trying. **Unlink**, then link again with a new code |
| School suspended | 403 `suspended` | Keeps trying slowly; results queue |

## Cloud API

Session routes (signed-in browser; same-origin check; role checked in Postgres):

| Method and path | Who |
|---|---|
| `GET /api/schools` | Any signed-in user: schools they belong to |
| `POST /api/schools` `{name, slug}` | Any signed-in user (5 per hour); becomes owner |
| `GET /api/schools/:id/devices` | Owner, admin |
| `POST /api/schools/:id/devices` `{name}` → `{device, code, expiresAt}` | Owner, admin (20 per hour) |
| `POST /api/schools/:id/devices/:deviceId/revoke` | Owner, admin |
| `GET /api/schools/:id/results` | Owner, admin, teacher |
| `GET /api/schools/:id/sync-history` | Owner, admin: recent batches and unresolved conflicts |

Device routes (no cookie, no Origin; `Authorization: Device <secret>`; limited per IP):

| Method and path | Limit |
|---|---|
| `POST /api/device/register` `{code, appVersion}` → `{deviceId, deviceName, secret, school}` | 10 per 10 min |
| `GET /api/device/status` → `{device, school}` | 60 per min |
| `POST /api/device/sync` `{batchId, results[≤200]}` → `{batchId, school, counts, results[]}` | 60 per min |

Errors carry `{error, reason?}`; `reason` is `revoked` or `suspended` where it applies.
The Vercel gateway (`api/gateway.mjs`) passes these paths by pattern and forwards the `Authorization` header.

## Database

Cloud: `migrations/postgres/005_school_devices.up.sql` (+ `.down.sql`), additive only.

- `school_devices`, `device_credentials` (SHA-256 hashes of the link code and the secret; never the values),
  `sync_batches`, `exam_results` (insert and read only: no update or delete policy), `sync_conflicts`.
- Row-level security, forced, on all five. A box can read its own credential row only through the hash it presents
  (`app.credential_hash`).
- A trigger stops anyone except GradePath platform staff from changing a school's `status`, so a suspended school
  cannot reactivate itself.

School Box: `school-box/drizzle/0003_cloud_sync.sql` adds `attempts`, `last_error`, `failed_at`, `cloud_status` to
`outbox` (SQLite `ALTER TABLE ADD`, applied automatically on start). Link state lives in the box's `meta` table under
`cloud`.

## Turning it on in production (owner steps, not done)

School features are **off** unless `GRADEPATH_SCHOOLS=on`. With it off, every school and device route answers 503 and
the page says school accounts aren't switched on. Existing student features are unaffected either way.

1. Back up the Neon database (Neon branch or `pg_dump`).
2. `npm run migrate:postgres -- --dry-run` with the owner connection string, check it lists 004 and 005, then run it
   without `--dry-run`.
3. Create the restricted role and grants from `docs/TENANCY.md` (role `gradepath_app`, NOSUPERUSER, NOBYPASSRLS).
4. Point Vercel's `DATABASE_URL` at `gradepath_app`, then set `GRADEPATH_SCHOOLS=on` and redeploy.
5. Sign in, create a test school, add a School Box, link a test box, run a short exam, and check the result arrives.

Rollback: unset `GRADEPATH_SCHOOLS` (instant). To remove the tables, run `005_school_devices.down.sql`
(drops synced results: export first).

## Not in this stage

- Down-sync of students, classes and exam settings from GradePath to the box: needs Phase 2 (terms, classes,
  subjects, enrolment), which does not exist yet.
- Resolving conflicts from the page (they are listed with counts; resolution is a Phase 4 results-management task).
- Staff invites (teachers can read results once a membership exists; there is no invite flow yet).
- Super-admin views of devices across schools (Phase 8).
