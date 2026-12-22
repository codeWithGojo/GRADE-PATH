# Database backup and recovery

## What exists (verified 21 Dec 2026)

| Capability | Status |
|---|---|
| Point-in-time restore (Neon history) | Available, **6-hour window** (`history_retention_seconds = 21600`) |
| Scheduled snapshots | None configured; no snapshots exist |
| Storage encryption at rest | Neon-managed (AWS) |
| Restore drill | **Passed**: branch `restore-test-20261221` created from `production` at 2026-12-21T00:00Z; migrations 1–3, 2 users, 1 session — matches production. Production untouched. |

## Drill of 22 Dec 2026: passed

Branch `upgrade-verify-20261222` was created from `production` as of 10:30:00 UTC. Created 12:21:29, checked 12:22:14, about
45 seconds. It held migration version 9, 2 users, 1 session, 0 payments, 0 schools and 85 policies, matching production.
This measures the database restore only. It does not include repointing the site, which was not rehearsed.
The branch is disposable and may be deleted. The 6-hour window and the absence of snapshots are unchanged.

## Objectives

| | Target now | Recommended once schools are live |
|---|---|---|
| RPO (data loss) | ≤ 6 h only if noticed within the window; otherwise the last manual branch | ≤ 24 h guaranteed: daily snapshot schedule or longer history (paid plan) |
| RTO (time to restore) | ~15 min (branch from timestamp + repoint `DATABASE_URL`) | same |

**Risk:** with a 6-hour window and no snapshots, corruption noticed the next morning cannot be undone. Before
`GRADEPATH_SCHOOLS=on`, the owner should either raise history retention (plan permitting) or add a daily snapshot
schedule (Neon console → Branches → production → Snapshots). That is a plan/cost decision for the owner.

## Procedures

### Before any production change
Create a branch from `production` named `pre-<change>-<date>`. It is instant and keeps that state indefinitely.

### Restore after bad data (never overwrite production in place)
1. Find a timestamp before the problem (UTC).
2. Neon: create branch from `production` at that timestamp, e.g. `recovery-<date>`.
3. Verify it read-only (row counts, the affected records).
4. Choose:
   - **Copy back selected rows** (preferred when only some records were damaged): export from the recovery branch,
     import into production in a reviewed transaction. Newer, unrelated production data is kept.
   - **Switch over**: point Vercel `DATABASE_URL` at the recovery branch (after giving `gradepath_app` a password
     there). Everything written to production after the timestamp is *not* on that branch — export it first.
5. Never use "Restore/reset branch" on `production` without a fresh `pre-restore` branch first; it replaces newer data.

### Restore drill (repeat monthly)
Create a branch from production at "now − 1 h", compare `schema_migrations` and table counts, delete the branch.

## Not done
- No snapshot schedule or longer retention (owner decision; may cost money).
- No off-Neon logical backup (`pg_dump`) routine. Recommended weekly once schools hold real data.
