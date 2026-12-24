# GradePath handover (21 Dec 2026)

This is the starting point for anyone picking up GradePath. Read it, then `PROGRESS.md`, `STATUS.md` and `CLAUDE.md`.
The "GradePath product roadmap" Claude Doc is the source of truth for what to build; ask the owner for access.

## 1. Where things stand

**22 Dec:** a large upgrade waits on branch `feat/upgrade-1-school-box`. Start with `docs/CLAUDE_EXECUTION_TRACKER.md`.

- **Live site:** Vercel project `gradepath` (Hobby). Production deploys from `main`.
- **Database:** Neon project `gradepath` (Postgres 18, eu-central-1), database `gradepath`, schema `gradepath`.
  - Branches: `production` (live, migrations 1–9), `staging` (migrations 1–9 plus `stg-*` test schools),
    `main` (old default, not live), `pre-009-20261221` (rollback point, keep until schools are live),
    `restore-test-20261221` (deleted 24 Dec 2026).
  - The live site connects as **`gradepath_app`**, a restricted role that row-level security applies to.
    Migrations run as `gradepath_owner`. Never point the app at the owner role.
- **School features** (schools, classes, scores, report cards, parents, School Box sync) are built and merged
  but **switched off**: `GRADEPATH_SCHOOLS` is not set in Vercel.
- **Waiting to merge:** branch `feat/neon-production-hardening` (Argon2id passwords, stricter role check,
  query timeouts, TLS guard, migration 009 files and docs). Clean merge into `main`; tests pass.

## 2. Getting set up

1. Node 24 or newer. Clone `codeWithGojo/GRADE-PATH`, then `npm ci`.
2. Copy `.env.example` to `.env`. Leave `DATABASE_URL` unset to use the local SQLite store, or point it at a
   **Neon branch of your own** (create one from `staging`). Never use `production` for development or tests.
3. `npm run dev` starts the site. After every change run `npm run lint`, `npm test` and `npm run build`.
4. Postgres migrations: `npm run migrate:postgres -- --dry-run` first, then without `--dry-run`, as `gradepath_owner`,
   against your own branch. Production migrations need the owner's approval.
5. School Box (offline exam server and desktop app) lives in `school-box/`; see `school-box/SCHOOL_BOX_SETUP.md`.

Access to ask the owner for: GitHub repo, Vercel project (as a member), Neon project (as a member).
Credentials are never shared in chat, files or commits.

## 3. House rules (from `CLAUDE.md`)

- One branch per phase (`feat/phase-N-...` or `feat/saas-phase-N-...`), pull requests into `main`, no direct pushes to `main`.
- Commit after every finished step and update `PROGRESS.md` (what is done, exact next step, open questions, branch).
- Never commit secrets. Paystack **test** keys only. No live billing.
- Ask the owner before: paid services, production schema changes, deleting data or files, pricing copy.
- Do not weaken row-level security to make something work. New school tables need `school_id`, forced RLS and
  policies, and `gradepath_app` grants (see `docs/TENANCY.md`, `docs/PRODUCTION_DATABASE_SECURITY.md`).
- Questions must be original or licensed; never scraped past papers.

## 4. What is left

### Before schools can go live (owner)
| Task | Notes |
|---|---|
| Merge `feat/neon-production-hardening` | Pull request into `main`; sign in once after the deploy |
| Longer backups | Neon has 6 h history and no snapshots; needs a paid plan (owner decision) |
| Set `GRADEPATH_SCHOOLS=on` | Last step, after the two above |

### School platform
| Phase | State | Blocked on | Docs |
|---|---|---|---|
| 5. School billing (school tiers; ₦1,000/week for students outside a school) | Not started | Owner's prices and billing period | `docs/SAAS_TRANSFORMATION_AUDIT.md` §5 |
| 7. Academic intelligence (weak topics, at-risk students, class and subject trends) | Not started | Nothing | Builds on `server/academics.mjs`, `server/results-calc.mjs` |
| 8. Platform super-admin (list schools, suspend, support view, audit) | Not started | Nothing | Uses `tenant_platform()` context, `audit_log` |
| School Box extras: Word import, item analysis, result slips, licence, WAEC theory marking | Partial | Code signing needs a paid certificate | `STATUS.md` School Box row |

### Student app
| Item | State | Blocked on |
|---|---|---|
| 500 JAMB questions | 106 JAMB-style (`bank-jamb.js`) + 154 practice (`bank-content.js`) | In progress on `feat/jamb-question-bank`: see `GradePath-Question-Bank/README.md` |
| Paystack plans, pause/resume | Partial, test mode | Pause needs a schema decision |
| Pricing section | Not started | Owner pricing copy |
| Theory practice and marking UI | Schema only (`bank.js`) | Nothing |
| AI tutor / AI theory marking | Built, off in production | Owner: cost and limits |
| Grade predictor, 5-credits tracker, timetable, combination checker, practicals, English tools | Not started | Nothing |
| Referrals, groups, low-data mode, install-app prompt | Not started | Nothing |
| Full maths rendering (KaTeX) | Basic renderer | Owner decision |

### Launch basics
Analytics (not started), school SEO pages (only `/` is indexable), accessibility audit (partial), scheduling the
Sunday "week ahead" email (built, not scheduled).

### Suggested order
1. Phase 7, then Phase 8 (no decisions needed).
2. Theory practice UI and the student tools.
3. Phase 5 and the pricing section once prices are signed off.

## 5. Key documents

| Topic | File |
|---|---|
| Overall status | `STATUS.md`, `PROGRESS.md` |
| SaaS plan and owner decisions | `docs/SAAS_TRANSFORMATION_AUDIT.md` |
| Tenancy and RLS | `docs/TENANCY.md` |
| Database security, roles, passwords | `docs/PRODUCTION_DATABASE_SECURITY.md` |
| Neon setup and production rollout | `docs/NEON_PRODUCTION_SETUP.md`, `docs/PRODUCTION_VERIFICATION_REPORT.md` |
| Backups and restore drill | `docs/DATABASE_BACKUP_AND_RECOVERY.md` |
| Performance and indexes | `docs/DATABASE_PERFORMANCE.md` |
| Phases 2, 3, 4, 6 | `docs/PHASE_*.md` |
| Privacy | `docs/SECURITY_AND_PRIVACY.md` |
