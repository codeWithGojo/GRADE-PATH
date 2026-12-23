# Self-Practice Centre

The Practice page (`#practice`) has six tabs: Practise, Mistakes, Bookmarks, Performance, Leaderboard, and "Exam quizzes & my questions"
(the earlier Practice page, unchanged). It works without an account and offline; signing in adds other devices and the leaderboard.

| Part | File |
|---|---|
| Rules (sets, timer, marking, notebook, syncing, performance) | `practice-centre-core.js` |
| Screens | `practice-centre-ui.js`, `practice.css` |
| Server | `server/practice.mjs`, routes in `server.mjs`, allow-list in `api/gateway.mjs` |
| Tables | `migrations/postgres/013_practice_centre.*`, SQLite migration 6 in `server/migrations.mjs` |
| Tests | `test/practice-core.test.mjs`, `test/practice-server.test.mjs` |

## Rules

- 168 multiple-choice questions, 16 of them the applied-reasoning starters. All keep their source label and "Draft" status until a teacher reviews them.
- A set is marked once. Pressing Submit twice, or on two devices, gives the same result.
- Timed sets submit themselves. The server allows 30 seconds' grace for a slow connection; later answers are marked but never ranked.
- An unfinished untimed set can be resumed for 7 days. One active set per account.
- Wrong answers go in the notebook once, with a count. Blanks don't. Missing an "understood" question again reopens it.
- A weak topic needs at least 3 answers and under 65%. Performance uses finished sets only.
- New sets count towards the existing free limit (3 a day). Mistake, bookmark and retry sets don't.
- Work is stored per account on the device. Practice done before signing in is added only if the student says it is theirs.

## API (signed-in users)

| Route | Does |
|---|---|
| `GET /api/practice` | Current set, attempts, bookmarks, notebook |
| `POST /api/practice/sessions` | The server picks the questions |
| `PUT`, `DELETE /api/practice/sessions/:id` | Save progress, end without marking |
| `POST /api/practice/sessions/:id/submit` | Mark it. Scores and user ids in the request are ignored |
| `POST /api/practice/sync` | Offline work: choices only; the server marks them, never ranks them |
| `GET`, `PUT /api/practice/leaderboard` | School or class board; join, leave, new nickname |

Without migration 013 these return 503 and the page keeps working on the device.

## Leaderboard

- Opt-in, per school record. Other students see a generated nickname, never a name, email or id. Free-text names aren't accepted.
- Weekly, by correct answers. Each question counts once a week, by its first answer. Needs 10 answers to appear.
- Only sets the server chose, finished in time and at a plausible speed (3 seconds an answer) count.
- Row-level security limits both tables to students of the same school. Staff have no access to them.
- **Limit:** answers ship with the page so that practice works offline, so a determined student can cheat. Use it for motivation, never for grades or prizes.
- **No global board.** It would compare children across schools who never agreed to it, and the limit above matters more at that scale.
- It needs school accounts, which are off in production.

## Turning it on in production (owner)

Migrations 010 to 013 aren't applied there. Follow `MIGRATIONS_010_012.md`; the dry run should then list 013 too.
Account sync needs 013, which needs 010 to 012 first. The leaderboard also needs `GRADEPATH_SCHOOLS=on`.
`013_practice_centre.down.sql` deletes all synced practice; what is on devices stays.
