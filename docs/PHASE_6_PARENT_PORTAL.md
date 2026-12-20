# Phase 6: parent and guardian portal (Stage C)

Branch `feat/saas-phase-6-parent-portal`, cut from `feat/saas-phase-4-academics` (merge Phase 4 first). Off in production
until the owner steps at the end are done.

## How a parent gets access

1. A school admin adds the guardian on **For schools → Parents and guardians**: full name, the email they'll sign in with,
   optional phone, and one or more children with the relationship (mother, father, guardian, other).
2. GradePath shows a one-time code (20 characters from 31 unambiguous ones, about 99 bits; stored only as a SHA-256 hash;
   valid 14 days). The school hands it over its own way: paper slip, phone call, its own email.
3. The parent signs in to GradePath **with that email** (verified, wherever email is set up), opens **Parents**, enters the
   code, sees which school and children it is for, ticks the consent statement and links.
4. Each link records the consent time, the account that consented and the consent wording version (`2026-12-v1`).

Knowing a child's admission number, name or GradePath id gives nothing: every lookup starts from the signed-in account's
own consented links (Postgres own-row policies), and is re-checked inside the school's context on every request.

- **Several guardians per child:** each is added and consents separately.
- **Several children per guardian:** one guardian record, one link per child. A child added after the parent joined
  appears on their Parents page as "waiting"; they confirm with consent, or decline it (the school sees "Declined by guardian").
- **Withdrawal:** the parent can withdraw consent for a child at any time; access stops at once and the school sees the reason.
- **Revocation and suspension:** admins can unlink a guardian from a child (with a reason) or suspend a guardian (no access
  to any child at that school, no notices, open codes cancelled) and reactivate them later.

## What a parent sees (minimum necessary)

For each active child: name, admission number, school, current class and term; for each **published** term, average,
position, attendance and the full report card (subject marks per assessment, grades, positions, class averages, teacher
and principal comments); School Box test scores; announcements for the whole school and the child's current class.
Unpublished (draft or locked) results are never shown. About other students, a parent sees only what a printed report
card carries: class size and each subject's class average. The highest and lowest marks are removed from the parent's copy.

## Notifications

In-app for every notice; email when the school's server has email set up (`RESEND_API_KEY`, `MAIL_FROM`) and the parent
hasn't turned email off. Emails say there is something new and link to the Parents page; they never contain marks or the
announcement text. Channels share one shape (`server/digest.mjs`): `email` works, `whatsapp` and `sms` are stubs to fill in.

| Trigger | Who gets it |
|---|---|
| An admin publishes a class's results for a term | Active guardians of each child in the class: "Ada's First term 2026/2027 report card is ready" (once per child and term, however often it is re-published) |
| Announcement (admins: whole school or a class; form teachers: their class) | Active guardians of children in the audience, one copy per parent |
| Attendance or academic notice about one student (that student's form teacher, or admins) | That child's active guardians |

Delivery is attempted straight after the action (up to 100 emails), three tries per notice; anything left stays `pending`.
A scheduled sender for large schools is a follow-up.

## Data (`migrations/postgres/008_guardians.*`, additive)

`guardians`, `guardian_links` (consent and revocation fields; the database refuses an active link without consent),
`guardian_invites`, `announcements`, `notifications` (per user, with email status), `guardian_access_log` (insert and read
only: no update or delete policy, so rows can't be changed). Forced row-level security on all six tables.

Logged: listing children, opening a child, opening a report card, giving, declining and withdrawing consent.

## API

Guardian side (signed in): `POST /api/guardian/preview`, `POST /api/guardian/accept` `{token, consent: true}`,
`GET /api/guardian/children`, `GET /api/guardian/children/:id`, `GET /api/guardian/children/:id/report-cards/:termId`,
`POST /api/guardian/children/:id/respond` `{accept, consent}`, `POST /api/guardian/children/:id/withdraw`,
`POST /api/guardian/preferences` `{emailNotices}`, `GET /api/notifications`, `POST /api/notifications/read`.

School side (`/api/schools/:id/...`): `GET|POST guardians`, `POST guardians/:id/invite|suspend|reactivate`,
`POST guardian-unlink`, `GET guardian-log` (admins); `GET|POST announcements`, `POST announcements/:id/withdraw`,
`POST notices` (staff, with the rules above). Publishing via `POST result-locks` now also notifies guardians.

## Nigerian data protection (NDPA 2023) notes

The school is the data controller for its students and their guardians; GradePath processes on its behalf. Before
launch the owner needs: a data-processing agreement with each school, a privacy notice for parents (what is shared,
why, how long, how to withdraw), a retention period for access logs and notifications, and a process for access and
deletion requests. Consent here records the parent's agreement to receive the child's records on GradePath; it does not
replace the school's own lawful basis for processing student data.

## Not in this phase

SMS/WhatsApp delivery, a scheduled email sender, daily attendance registers (attendance comes from report cards),
parent–teacher messaging, fee information.

## Owner steps before it works in production

Back up Neon, apply migrations 004–008 (`npm run migrate:postgres -- --dry-run` first), point `DATABASE_URL` at the
`gradepath_app` role, set `GRADEPATH_SCHOOLS=on`. With email configured, parents must verify their email before linking.
