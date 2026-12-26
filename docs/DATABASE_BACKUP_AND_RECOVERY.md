# Database backup and recovery

## What exists (verified 21 Dec 2026)

| Capability | Status |
|---|---|
| Point-in-time restore (Neon history) | Available, **6-hour window** (`history_retention_seconds = 21600`) |
| Scheduled snapshots | None configured; no snapshots exist |
| Daily copy outside Neon | Built on `feat/phase-39-outside-backups`. **Not running yet**: it needs the owner's setup below |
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
`GRADEPATH_SCHOOLS=on`, the daily copy below must be running and one of its copies must have been put back by the owner.
The owner chose copies outside Neon over a paid Neon plan on 26 Dec 2026.

## The daily copy outside Neon

Every night GitHub reads the whole database, locks the copy, puts it into a throwaway database and compares every row. Only then is it kept, for 35 days.
If any step fails, the run fails and GitHub emails the owner. The code is `server/backup.mjs` and `scripts/backup.mjs`.

- **Private repository only.** GradePath's code is public, and anyone could download files its runs save. The job stops if its repository is public.
- **Two keys.** GitHub holds the public key, which can only lock. The private key opens copies and stays with the owner. If it is lost, no copy can be opened.
- **At most a day is lost**, or less if the problem is noticed within Neon's 6 hours.
- **Not in a copy:** Vercel's settings and passwords, and the password of `gradepath_app`.
- **People who delete their account** stay in the locked copies for up to 35 days. The privacy page should say so before schools open. After putting a copy back, delete those accounts again.

### Set it up (owner, about 20 minutes, after this branch is on `main`)
1. On your computer, in the GradePath folder, make the keys in a folder outside the code: `npm run backup -- key --out C:\GradePath-keys`.
   Keep `gradepath-backup-private.pem` in two safe places, such as a USB drive and a password manager.
2. **Choose the branch `production` first.** Neon opens on a branch called `main`, which is old and not the live site; a copy of it would look fine and be useless.
   In Neon's SQL editor, on `production`, run `ops/backup/backup-role.sql` with a long random password of your own in place of `CHANGE-THIS`. This account can only read.
3. On GitHub, make a new **private** repository, for example `gradepath-backups`. Add `ops/backup/daily-copy.yml` to it as `.github/workflows/daily-copy.yml`.
4. In that repository, Settings → Secrets and variables → Actions:
   - Secret `BACKUP_DATABASE_URL`: Neon's **direct** connection string for the branch `production` (no `-pooler`) with `gradepath_backup` and its password, ending in `sslmode=require`.
   - Variable `GRADEPATH_BACKUP_PUBLIC_KEY`: everything in `gradepath-backup-public.pem`.
5. Actions → Daily copy → Run workflow. It should end with "Saved and checked", with migration 29 or later and the number of accounts you expect. Migration 3 means it copied the wrong branch.
6. Download that copy and open it: `npm run backup -- check FILE.gpbackup --key C:\GradePath-keys\gradepath-backup-private.pem`. Repeat this every month: it proves that your key works.
7. In GitHub's notification settings, keep email on for failed Actions.

GitHub emails about a run that fails, not about one that never starts. The monthly check in step 6 covers that.

### Put a copy back
1. Make a new, empty Neon project or database. Never use the live one: the command refuses a database that already has accounts.
2. Set `RESTORE_DATABASE_URL` to its owner connection string and run `npm run backup -- restore FILE.gpbackup --key KEYFILE`. It keeps nothing unless every row matches.
3. Apply newer migrations if there are any, give `gradepath_app` a password, then point Vercel's `DATABASE_URL` at it.

## Daily reminders

Vercel calls `/api/jobs/daily` at 08:00 in Nigeria. It reminds schools, organisations and centres whose plan ends within 7 days or has just ended, once per period.
It does nothing until `CRON_SECRET` (at least 32 random characters) is set in Vercel. Vercel doesn't email about a failed call; the button in Super Admin still sends the same reminders.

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
- The daily copy hasn't run against Neon or on GitHub yet. It was tested with a local database, including over a real connection with 60,000 accounts.
- Pointing the live site at a restored database has never been rehearsed.
