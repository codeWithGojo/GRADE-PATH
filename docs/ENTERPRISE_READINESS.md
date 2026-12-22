# Enterprise readiness

A plan and an honest state. "Not done" means nobody has done it.

| Area | State | Next step |
|---|---|---|
| Load testing | **Not done** | Before the first large centre: 200 candidates saving at once on a Neon branch with the real compute size. Pass at p95 under 500 ms and no lost answers. |
| Monitoring | Structured error logs with personal data removed | Uptime check on `/api/status`; alert on 5xx above 1% for 5 minutes, and on failed webhooks |
| Backups | 6-hour history only; restore rehearsed in about 45 s | Daily snapshots (owner, may cost money) |
| Disaster recovery | Database restore tested; switching the site to a restored copy not rehearsed | Rehearse once on staging |
| Release and rollback | Feature switch, additive migrations, tested rollback files | See `MIGRATIONS_010_012.md` |
| Tenant isolation | Row-level security plus server checks, with attack tests | External penetration test |
| Audit trail | School, centre, organisation and billing changes; the app can't edit it | Choose how long to keep it |
| Privacy | Consent recorded for guardians, applicants and candidates; guardians can withdraw | Legal review against the Nigeria Data Protection Act; privacy policy covering schools and centres |
| Data retention | **No automatic deletion** | Owner to decide. Suggested start: rejected applications 12 months, candidate contacts 24 months, fee records 6 years. |
| Account deletion | Works; a sole owner must hand over first | Hand-over is done by GradePath in the database; no screen yet |
| Accessibility | Labels, keyboard use, focus and contrast checked by tests | A session with a screen-reader user |

## If something goes wrong

1. Unset `GRADEPATH_SCHOOLS` and redeploy. Student tools keep working.
2. Data damaged: follow `DATABASE_BACKUP_AND_RECOVERY.md`. **You have 6 hours** until snapshots are set up.
3. Payment dispute: compare the invoice reference with Paystack. Never edit a payment row by hand.
4. Leaked secret: replace it at the provider, update Vercel, redeploy, then look at the logs.
