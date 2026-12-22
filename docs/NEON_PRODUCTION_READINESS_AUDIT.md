# Neon production readiness (22 Dec 2026)

Read-only audit of `production` (Postgres 18, eu-central-1), ~12:21 UTC. No production row, role, setting or flag was changed.

## Verdict: **NO-GO** for `GRADEPATH_SCHOOLS=on`

| Condition | State | Blocks? |
|---|---|---|
| Migrations 1–9 applied | Verified | No |
| Restricted app role `gradepath_app` | Verified: no superuser, BYPASSRLS, create or replication rights; member of nothing | No |
| RLS forced on every table with `school_id` | Verified: 26 of 26, plus `schools` | No |
| Restore works | Verified by drill, about 45 s | No |
| **Backup window** | **6 hours; no snapshots; no schedule** | **Yes** |
| **Production branch protection** | **Off (plan limit)** | **Yes, or owner accepts the risk** |
| **Role the live site uses today** | Seen as `gradepath_app` on 21 Dec; **not reconfirmed on 22 Dec** | **Yes, recheck** |
| **Vercel environment** | Not visible to this connector | **Yes, owner check** |
| Migrations 010+ from this branch | Not applied to production | Yes, for the new features |

## What the owner must do

1. Neon console → production branch → Snapshots: set a daily schedule, or raise history retention to at least 7 days. This may cost money.
2. Sign in on the live site, then in the Neon SQL editor run
   `SELECT usename, count(*) FROM pg_stat_activity WHERE datname='gradepath' GROUP BY 1;` and confirm `gradepath_app` appears.
3. Vercel → Settings → Environment Variables: confirm `DATABASE_URL` uses the pooled host with `sslmode=require`, and that
   `GRADEPATH_SCHOOLS` is unset.
4. Approve the new migrations. Create a `pre-010-<date>` branch first, then run them in order.
5. Only then set `GRADEPATH_SCHOOLS=on`. To switch off again, unset it and redeploy; the data stays.

## Other facts

- 42 tables. 15 have no RLS by design: users, sessions, tokens, payments, limits and other global tables. The app checks access to them itself.
- The app cannot change `audit_log`, delete `exam_results`, or write `schema_migrations`.
- 2 users, 0 schools, 0 payments. Password hashes upgrade to Argon2id at each user's next sign-in; none has upgraded yet.
- The live status page reports email, AI and payments as off.
