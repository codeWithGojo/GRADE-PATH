# GradePath 2.0: where it stands (24 Dec 2026)

**69% of the brief is fully built: 27 of the 39 features listed in `ERP_AUDIT_AND_PLAN.md`. The other 12 are partly built, and none is untouched.** It counts
features, not effort, and a partly built one counts as nothing. Built and tested on this PC is not the same as live: three of the 27 (payroll, the online badge, JAMB
run by a school) wait on branches, and school accounts are switched off on the live site.

## Completed

| | On the live site | Tested |
|---|---|---|
| Roles, permissions, campuses, departments, modules, activity log | Yes, school accounts off | Yes |
| Programmes, courses, semesters, CGPA, own names | Yes, school accounts off | Yes |
| Results approval; school finance with a second person | Yes, school accounts off | Yes |
| Super Admin as its own app | Yes | Yes |
| Leave, workload, salaries, payroll | **No**, database ready | Yes, on this PC |
| School Box online, with badge, colour and menu | **No**, database ready | Yes, on this PC |
| JAMB run by a school | **No**, database ready | Yes, on this PC |
| The database refuses outsiders; faster large schools | Database rules yes, faster pages no | Yes, on this PC |

## Partially completed

| Feature | What is missing |
|---|---|
| Institutional documents | Letters, certificates and transcripts as documents |
| Discounts and fees | Fees set by programme |
| Leave, workload, performance | Performance reviews |
| Email and SMS | An email key; SMS is only a stub |
| School analytics | Trends over time |
| Platform dashboard and analytics (2 rows) | More than counts, sign-ups and revenue |
| Plans | Basic, Professional and Enterprise, with prices from the owner |
| Audit logs | The value before each change |
| Platform configuration | Secrets stay in Vercel, on purpose |
| JAMB question bank | 2,528 of 20,000 written, 0 approved by a teacher |
| Navigation and widgets | Rearranging the parts of Today |

## Not started

A global leaderboard (on purpose), and notes for 9 JAMB subjects. Left out because the brief says so: a new AI module and an Operators module.

## Blocked, waiting for the owner

- The release: the database is done (migrations 020 to 023). Still to do: the merge, which puts the new code live. See `RELEASE_020_023.md`.
- Prices, a Paystack test run, an email key, an SMS provider, longer database backups, and a teacher to approve questions.
- Before launch: an authenticator for Super Admin instead of a password alone, and a second Super Admin.

## Tested and verified, and what isn't

Results and failures are in `QUALITY_REPORT.md`. **Not verified:** the new code of 3d, 3e, 5 and 6 on Neon or Vercel (its migrations were rehearsed on a Neon copy), how many people the live site can carry, Paystack
with real test keys, email, a screen reader, a real phone, and printing.
