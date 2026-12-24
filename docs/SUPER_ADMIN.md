# GradePath Super Admin

A separate program for the people who run GradePath. It shares the database with the student site and nothing else: its own address,
pages, routes, cookie and session. Code: `server/admin-app.mjs`, `server/admin-auth.mjs`, `server/admin-office.mjs`, `server/support.mjs`,
`admin/`, migration `019_super_admin`.

## Who gets in

- The staff list is the table `platform_staff`, not a school role and not `users.role`. Migration 019 copies today's admins into it as Super Admins.
- Sign-in needs the person's GradePath password **and** a code from an authenticator app. Each code works once. Eight recovery codes, each good
  for one sign-in, cover a lost phone.
- A session ends after 30 idle minutes, or 8 hours. Removing someone ends theirs at once.
- Suspending a school or account, changing plans, settings or staff, and deciding on a centre need the password and a new code again, unless that was
  done in the last 15 minutes.
- Tries are limited per address, per person and per address and person together. Someone who floods one email can delay that person's sign-in by up to 10 minutes.

| Level | Opens |
|---|---|
| Super Admin | Everything, including staff, settings and the activity log |
| Support | Overview, schools (approve, refuse, suspend), CBT centres, support, accounts, announcements, health |
| Billing | Overview, schools (view, modules), plans, customers, income |

The database refuses to remove the last Super Admin or to let anyone change their own level.

## What it does

| Page | Notes |
|---|---|
| Overview | What is waiting, and totals |
| Growth | Twelve months of new accounts, use, who came back and quiet schools (`docs/GROWTH_AND_HISTORY.md`) |
| Schools | Search, filter, profile; put your name on a new school while you check it; approve or refuse with a reason; suspend; modules for one school |
| CBT centres | The review that used to be on the student site |
| Support | Tickets people write from Your account, Help. Staff notes are hidden from them by the database |
| Accounts | Search; suspend with a reason; sign out everywhere; send a reset link (needs email). Opening an account is recorded |
| Plans and income | Prices, limits, trials, and which modules a plan includes |
| Announcements | Up to 90 days, for everyone or school staff; shown on the student site |
| Health | Student site, database, database version, email, payments, School Boxes, late tickets |
| Activity | Every recorded change, with old and new values for changes made here. A school's own values are never shown. Nobody can edit it |
| Settings | Check new schools first; new accounts; support messages; Study Pal allowances |

It shows counts and account details. It doesn't show results, student records, messages between schools and parents, or salaries.

**New schools wait.** The database sets a new school to waiting whatever the app sends. The owner can correct a refused school and send it again.
Schools that already exist aren't changed.

**Under review** (migration 029, `docs/RELEASE_029.md`; live since 24 Dec 2026). Anyone who can approve schools can start a review, which puts their name on the school.
Until they finish, only they can approve or refuse it. They can put it back, or someone else can take it over; both are recorded. If the
checker's account is deleted, anyone can pick it up. Starting a review isn't required: a waiting school can still be decided at once.
The owner sees that the school is being checked, not by whom, and gets no email about it. There is no private note while checking: a note goes
with the decision, and the owner sees it. A school's own activity log says "GradePath" for what GradePath's staff did, not their names.
Undoing 029 puts schools under review back to waiting.

**Modules in plans.** Every plan includes every module until you untick one. A choice for one school wins over its plan. A module left out is
closed by the database, and its records are kept. JAMB practice isn't a module, so no plan can remove it.

## The student site

The old admin cards and the routes `/api/platform/…` and `/api/admin/…` answer "Page not found". `GRADEPATH_SITE_ADMIN=on` brings them back; leave it off.
Help, announcements and the new-accounts switch work whether or not school accounts are on.

## Setting it up

Order matters: **migrations 016 to 019 go in before this code is deployed.** The student site's sign-in reads a column that 019 adds.

1. Apply the migrations (rehearse on a copy and back up first).
2. In the separate Vercel project, set Root Directory to `admin` and keep "Include files outside the root directory" on. `admin/vercel.json` does the rest.
   Done 24 Dec 2026: project `gradepath-super-admin` (scope `favour12`), linked to `codeWithGojo/GRADE-PATH`, production branch `main`.
   Vercel made the first build (`a13b97e`, the same code as `main`) production, at `https://project-wwpz7.vercel.app`. With no settings it answers
   "Super Admin isn't set up yet." to every request and has no database connection. Redeployed with all five settings the same day: sign-in now reaches the database.
3. Add these settings to that project only, for **Production** only, so preview builds never reach the real database. Then redeploy:

| Setting | Value |
|---|---|
| `DATABASE_URL` | Its own restricted login, `gradepath_admin`, on the production pooled host (`docs/NEON_PRODUCTION_SETUP.md`). The student site's value is locked in Vercel and can't be copied |
| `GRADEPATH_ADMIN_URL` | This app's own https address. Added 24 Dec 2026 |
| `GRADEPATH_ADMIN_KEY` | 32 random bytes in base64url. It locks the authenticator secrets; if it is lost, everyone must set up again |
| `GRADEPATH_ADMIN_SETUP_CODE` | At least 16 random characters, for the first sign-in only. Remove it afterwards |
| `GRADEPATH_ADMIN_PASSWORD_ONLY` | Optional, **for building only**. The email of a staff account that may sign in with its password alone until it adds a phone. Leave it out to need phone codes from everyone. **Remove it before launch** |
| `PUBLIC_URL` | The student site's address, for the health check and reset links. Added 24 Dec 2026 |
| `RESEND_API_KEY`, `MAIL_FROM` | Optional; the same as the student site |
| `PAYSTACK_SECRET_KEY` | Optional; test key only |

Make a key with:

```
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

4. Open the address, choose "First time here?", and type your password and the setup code.
5. Add a second Super Admin, so one lost phone can't lock everyone out.

To run it on your own computer, put the settings in `.env` and use `npm run super-admin`.

If the only Super Admin loses both phone and recovery codes, someone with the database owner's access must clear `enrolled_at`, `totp_secret` and
`totp_step` in that person's `platform_staff` row; the setup code then works again.

## Checks

`test/super-admin.test.mjs` tries every route as an owner, teacher, parent and student, with four kinds of cookie; every route at each level; and direct SQL
against schools, tickets, staff and modules. `scripts/e2e-super-admin.mjs` drives the real pages, down to 360 px in dark theme.

**Not checked:** signing in on the real Vercel deployment (its pages, security headers and refusal without settings are checked), the app running against Neon (the migration was rehearsed there, `docs/MIGRATIONS_016_019.md`), load, screen readers, a real authenticator app (codes match the published test values).
