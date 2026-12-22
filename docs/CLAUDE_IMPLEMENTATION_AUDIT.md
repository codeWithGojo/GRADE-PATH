# Implementation audit (22 Dec 2026)

Base: `origin/main` @ `6526432` (Phases 1–8 merged) plus the two handover commits. Branch: `feat/upgrade-1-school-box`.
Method: read the repository, ran its checks, read the production catalog in a READ ONLY transaction, restored a copy.

## Existing architecture

| Part | What it is |
|---|---|
| Web app | Plain HTML/CSS/JS on one `index.html`, hash/path routes (`routes.js`), service worker, no framework. CSP forbids inline scripts and styles. |
| Server | Node ≥ 24, `server.mjs` with a table of school routes, modules in `server/`; hosted as one Vercel function, `api/gateway.mjs`. |
| Data | SQLite locally; Neon Postgres schema `gradepath` when hosted. Drizzle for school modules. PGlite runs the real migrations in tests. |
| Tenancy | `server/tenancy.mjs` sets a transaction-local user and school. 26 school tables have forced RLS plus restrictive role policies (009). |
| School Box | Electron + Express + SQLite desktop server for exam halls; reuses `cbt.js` and `bank.js`; links to a school and syncs. |

## Feature state before this upgrade

| Area | State | Evidence |
|---|---|---|
| Student records, classes, subjects, sessions, terms, CSV import, promotion | Complete | `server/school-core.mjs` |
| Assessment, grades, broadsheets, report cards, locks | Complete | `server/academics.mjs` |
| Guardian invites, consent, revocation, access log, announcements | Complete | `server/guardians.mjs` |
| School Box CBT, live room, imports, sync, backups, updates | Complete function, poor UX | `school-box/src` |
| Class insights; platform list/suspend schools | Complete | `server/intelligence.mjs`, `server/platform.mjs` |
| Individual Paystack subscriptions | Complete, off in production | `server/billing.mjs` |
| Notifications | Partial: in-app and email work; **WhatsApp and SMS are stubs** | `server/digest.mjs` |
| Staff management | Partial: invite and role only | `server/school-core.mjs` |
| Admissions, attendance, timetable, assignments, calendar, fees | Missing | no table, route or page |
| CBT centres | Missing | — |
| School, organisation and centre billing; quotas; revenue dashboard | Missing | — |
| Organisations and campuses | Missing | — |
| Student sign-in to school records | Partial: `student` role and `students.user_id` exist, nothing uses them | — |

## Bugs and risks found

| # | Severity | Finding |
|---|---|---|
| 1 | High | School Box: a PIN copied by double-click on Windows carries a trailing space and is refused. Reproduced in Chromium. |
| 2 | High | Production restore window is 6 hours, with no snapshots. Blocks school launch. |
| 3 | Medium | School Box has no screen for staff accounts, student PIN reset or the change log, though the service supports them. |
| 4 | Medium | 28 foreign keys have no leading index, including `sessions.user_id`. |
| 5 | Low | Four tenant helper functions have no fixed `search_path`. They run as the caller, so there is no privilege gain. |
| 6 | Low | `npm run build` failed once with no message, then passed. Cause unknown. |

## Database and Neon

Production has migrations 1–9. The restricted role, RLS and grants match the repository. New work starts at migration 010.
Detail: `NEON_PRODUCTION_READINESS_AUDIT.md`, `NEON_SECURITY_VERIFICATION.md`.

## School Box UX problems

Dark only; every tool stacked in one column; no navigation or overview; no way to find a student; serif headings and a
near-black/red palette unlike a work tool; raw status text for errors; no sync state in the staff app.

## Order of work and dependencies

1. PIN fix → 2. School Box shell, theme, screens → 3. Migration 010 school operations → 4. CBT centres →
5. Institutional billing (needs schools and centres to exist) → 6. Organisations and portals → 7. Regression and packaging.

Main risks: School Box UI tests click elements directly, so navigation changes must update them; every new school table must
force RLS or the security test fails; institutional prices are the owner's decision; no production change is made here.
