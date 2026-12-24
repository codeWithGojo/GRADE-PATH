// Self-Practice Centre: saved sessions, graded attempts, bookmarks, the mistake notebook and the school leaderboard.
// The browser sends which option was chosen and nothing else is believed: the server grades from its own copy of the
// question bank, uses its own clock, and takes the user from the session cookie. Every statement on the practice_*
// study tables is limited to that user's id.
// The bank also ships to browsers (the app works offline), so a determined student can read the answers there. The
// leaderboard therefore only counts sets the server started and timed, and is for motivation, not for grading.
import { randomUUID, randomInt } from "node:crypto";
import { sql } from "drizzle-orm";
import { AppError, clean, transaction } from "./store.mjs";
import { rows, one, num, lagosDay } from "./school-kit.mjs";
import Core from "../practice-centre-core.js";
import Bank from "../bank.js";
import Content from "../bank-content.js";

const DAY = 86_400_000;
export const GRACE = 30_000;             // a submission may arrive this long after the time limit
export const IDLE = 7 * DAY;             // an untimed session closes after a week without activity
export const MIN_PER_ANSWER = 3_000;     // faster than this on average does not count on a leaderboard
export const BOARD_MINIMUM = 10;         // questions in a week before a student is ranked
const ATTEMPTS_SENT = 200;
const MODES = ["set", "weak", "bookmarks", "mistakes", "retry"];
const DIFFICULTIES = ["mixed", "easy", "medium", "hard"];
const ID = /^[\w-]{8,64}$/;
const FIRST = ["Bright", "Swift", "Calm", "Bold", "Keen", "Sunny", "Steady", "Clever", "Brave", "Quiet", "Golden", "Lively", "Gentle", "Noble", "Sharp", "Happy"];
const SECOND = ["Falcon", "Baobab", "River", "Lantern", "Comet", "Palm", "Drum", "Kite", "Harbour", "Cedar", "Eagle", "Compass", "Mango", "Anchor", "Sparrow", "Summit"];

const errorCode = error => error?.code ?? error?.cause?.code;
const inList = values => values.map(() => "?").join(",");
const intList = value => { try { return JSON.parse(value); } catch { return null; } };

export function createPractice(db, tenancy, { now = () => Date.now(), questions = Core.bankQuestions(Content, Bank) } = {}) {
  const bank = new Map(questions.map(q => [q.id, q]));
  const together = work => db.unlocked ? db.unlocked(work) : transaction(db, work);

  /* Keeps only real options of questions in this set. */
  function cleanAnswers(input, ids) {
    const out = {};
    if (!input || typeof input !== "object" || Array.isArray(input)) return out;
    for (const id of ids) {
      const given = Object.hasOwn(input, id) ? input[id] : null;
      if (Number.isInteger(given) && given >= 0 && given < bank.get(id).options.length) out[id] = given;
    }
    return out;
  }

  /* ---------- writing one graded attempt (always inside together()) ---------- */

  async function record(userId, attempt) {
    const { id, mode, label, subject, ids, answers, startedAt, submittedAt, verified, ranked } = attempt;
    const graded = Core.grade(ids.map(q => bank.get(q)), answers);
    const answered = graded.responses.filter(r => r.given !== null).length;
    const added = await db.prepare(`INSERT INTO practice_attempts(user_id, id, mode, label, subject, total, answered, correct, started_at, submitted_at, duration_ms, verified, ranked)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id, id) DO NOTHING`)
      .run(userId, id, mode, label, subject, graded.total, answered, graded.correct, startedAt, submittedAt, Math.max(0, submittedAt - startedAt), verified ? 1 : 0, ranked ? 1 : 0);
    if (!added.changes) return false;
    await db.prepare("INSERT INTO practice_answers(user_id, attempt_id, position, question_id, subject, topic, difficulty, given, correct) VALUES "
      + graded.responses.map(() => "(?,?,?,?,?,?,?,?,?)").join(","))
      .run(...graded.responses.flatMap((r, i) => [userId, id, i, r.questionId, r.subject, r.topic, r.difficulty, r.given, r.correct ? 1 : 0]));
    const wrong = graded.responses.filter(r => r.given !== null && !r.correct);
    if (wrong.length) await db.prepare("INSERT INTO practice_mistakes(user_id, question_id, given, times_wrong, first_at, last_at) VALUES " + wrong.map(() => "(?,?,?,1,?,?)").join(",")
      + ` ON CONFLICT(user_id, question_id) DO UPDATE SET times_wrong = practice_mistakes.times_wrong + 1,
        given = CASE WHEN excluded.last_at >= practice_mistakes.last_at THEN excluded.given ELSE practice_mistakes.given END,
        status = CASE WHEN practice_mistakes.reviewed_at IS NULL OR excluded.last_at > practice_mistakes.reviewed_at THEN 'review' ELSE practice_mistakes.status END,
        first_at = CASE WHEN excluded.first_at < practice_mistakes.first_at THEN excluded.first_at ELSE practice_mistakes.first_at END,
        last_at = CASE WHEN excluded.last_at > practice_mistakes.last_at THEN excluded.last_at ELSE practice_mistakes.last_at END`)
      .run(...wrong.flatMap(r => [userId, r.questionId, r.given, submittedAt, submittedAt]));
    return true;
  }

  /* ---------- reading ---------- */

  const sessionView = row => row && ({
    id: row.id, mode: row.mode, label: row.label, subject: row.subject, topic: row.topic, difficulty: row.difficulty,
    questionIds: intList(row.question_ids) || [], answers: intList(row.answers) || {}, current: row.current_index,
    startedAt: row.started_at, endsAt: row.ends_at, updatedAt: row.updated_at
  });

  async function attemptsOf(userId, id = null) {
    const list = id ? await db.prepare("SELECT * FROM practice_attempts WHERE user_id=? AND id=?").all(userId, id)
      : await db.prepare("SELECT * FROM practice_attempts WHERE user_id=? ORDER BY submitted_at DESC, id LIMIT " + ATTEMPTS_SENT).all(userId);
    if (!list.length) return [];
    const answers = await db.prepare("SELECT attempt_id, question_id, subject, topic, difficulty, given, correct FROM practice_answers WHERE user_id=? AND attempt_id IN (" + inList(list) + ") ORDER BY attempt_id, position")
      .all(userId, ...list.map(a => a.id));
    const byAttempt = new Map(list.map(a => [a.id, []]));
    for (const a of answers) byAttempt.get(a.attempt_id).push({ questionId: a.question_id, subject: a.subject, topic: a.topic, difficulty: a.difficulty, given: a.given, correct: a.correct === 1,
      reasoningType: bank.get(a.question_id)?.reasoningType === "applied" ? "applied" : "standard" });
    return list.map(a => ({ id: a.id, mode: a.mode, label: a.label, subject: a.subject || "Mixed", total: a.total, answered: a.answered, correct: a.correct,
      startedAt: a.started_at, at: a.submitted_at, durationMs: a.duration_ms, verified: a.verified === 1, ranked: a.ranked === 1, responses: byAttempt.get(a.id) }));
  }

  /* Closes a session whose time has gone, so it can never come back as active. Saved answers are marked. */
  async function settle(userId) {
    const row = await db.prepare("SELECT * FROM practice_sessions WHERE user_id=? AND status='active'").get(userId);
    if (!row) return null;
    const at = now(), timedOut = row.ends_at !== null && at > row.ends_at + 2 * GRACE, idle = row.ends_at === null && at > row.updated_at + IDLE;
    if (!timedOut && !idle) return null;
    const session = sessionView(row), answers = cleanAnswers(session.answers, session.questionIds), marked = timedOut && Object.keys(answers).length > 0;
    await together(async () => {
      const claimed = await db.prepare("UPDATE practice_sessions SET status=? WHERE user_id=? AND id=? AND status='active'").run(marked ? "submitted" : "expired", userId, row.id);
      if (claimed.changes && marked) await record(userId, finished(session, answers, row.ends_at, true));
    });
    return { id: row.id, label: row.label, outcome: marked ? "marked" : "expired" };
  }

  const finished = (session, answers, submittedAt, inTime) => ({
    id: session.id, mode: session.mode, label: session.label, subject: session.subject, ids: session.questionIds, answers, startedAt: session.startedAt, submittedAt, verified: true,
    ranked: inTime && session.mode === "set" && Object.keys(answers).length > 0 && submittedAt - session.startedAt >= MIN_PER_ANSWER * Object.keys(answers).length
  });

  async function state(user) {
    const closed = await settle(user.id);
    const session = await db.prepare("SELECT * FROM practice_sessions WHERE user_id=? AND status='active'").get(user.id);
    const bookmarks = await db.prepare("SELECT question_id, created_at FROM practice_bookmarks WHERE user_id=? ORDER BY created_at DESC, question_id").all(user.id);
    const mistakes = await db.prepare("SELECT question_id, given, times_wrong, first_at, last_at, status FROM practice_mistakes WHERE user_id=? ORDER BY last_at DESC, question_id").all(user.id);
    return {
      now: now(), closed, session: sessionView(session) || null, attempts: await attemptsOf(user.id),
      bookmarks: bookmarks.map(b => ({ id: b.question_id, at: b.created_at })),
      mistakes: mistakes.map(m => ({ id: m.question_id, given: m.given, times: m.times_wrong, firstAt: m.first_at, at: m.last_at, understood: m.status === "understood" }))
    };
  }

  /* ---------- sessions ---------- */

  async function start(user, input = {}) {
    await settle(user.id);
    const mode = MODES.includes(input.mode) ? input.mode : "set";
    const seconds = input.seconds === undefined || input.seconds === null ? 0 : input.seconds;
    if (!Number.isInteger(seconds) || seconds < 0 || (seconds > 0 && seconds < 30) || seconds > 10_800) throw new AppError(400, "Choose a time limit from the list.");
    const difficulty = DIFFICULTIES.includes(input.difficulty) ? input.difficulty : "mixed";
    let ids, subject = "", topic = "";
    if (mode === "set") {
      subject = clean(input.subject, 80); topic = clean(input.topic, 80);
      const set = Core.buildSet(questions, { subject, topic, difficulty, count: input.count, reasoningType: input.reasoningType === "applied" ? "applied" : "all", seed: randomInt(1, 2 ** 31) });
      ids = set.questions.map(q => q.id);
    } else {
      ids = [...new Set(Array.isArray(input.questionIds) ? input.questionIds : [])].filter(id => bank.has(id)).slice(0, 100);
      const subjects = new Set(ids.map(id => bank.get(id).subject));
      if (subjects.size === 1) [subject] = subjects;
    }
    if (!ids.length) throw new AppError(404, "No questions match those choices.");
    const label = clean(input.label, 120) || (topic || subject || "Mixed practice"), at = now(), id = randomUUID();
    try {
      await together(async () => {
        await db.prepare("UPDATE practice_sessions SET status='abandoned', updated_at=? WHERE user_id=? AND status='active'").run(at, user.id);
        await db.prepare("INSERT INTO practice_sessions(user_id, id, mode, label, subject, topic, difficulty, question_ids, started_at, ends_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
          .run(user.id, id, mode, label, subject, topic, difficulty, JSON.stringify(ids), at, seconds ? at + seconds * 1000 : null, at);
      });
    } catch (error) {
      if (errorCode(error) === "23505") throw new AppError(409, "Another practice set has just started on your account. Refresh to see it.");
      throw error;
    }
    return { now: at, session: sessionView(await db.prepare("SELECT * FROM practice_sessions WHERE user_id=? AND id=?").get(user.id, id)) };
  }

  async function find(user, id) {
    const row = ID.test(id) ? await db.prepare("SELECT * FROM practice_sessions WHERE user_id=? AND id=?").get(user.id, id) : null;
    if (!row) throw new AppError(404, "Practice session not found.");
    return row;
  }

  async function save(user, id, input = {}) {
    const row = await find(user, id), at = now();
    if (row.status !== "active" || (row.ends_at !== null && at > row.ends_at + GRACE)) throw new AppError(409, "This practice session has ended.");
    const ids = intList(row.question_ids);
    const current = Number.isInteger(input.current) ? Math.min(Math.max(input.current, 0), ids.length - 1) : row.current_index;
    const done = await db.prepare("UPDATE practice_sessions SET answers=?, current_index=?, updated_at=? WHERE user_id=? AND id=? AND status='active'")
      .run(JSON.stringify(cleanAnswers(input.answers, ids)), current, at, user.id, id);
    if (!done.changes) throw new AppError(409, "This practice session has ended.");
    return { saved: at };
  }

  /* Safe to repeat: the second and later calls return the result already stored. */
  async function submit(user, id, input = {}) {
    const session = sessionView(await find(user, id)), at = now();
    const inTime = session.endsAt === null || at <= session.endsAt + GRACE;
    const answers = cleanAnswers(input.answers ?? session.answers, session.questionIds);
    await together(async () => {
      const claimed = await db.prepare("UPDATE practice_sessions SET status='submitted', answers=?, updated_at=? WHERE user_id=? AND id=? AND status<>'submitted'").run(JSON.stringify(answers), at, user.id, id);
      if (claimed.changes) await record(user.id, finished(session, answers, inTime && session.endsAt !== null ? Math.min(at, session.endsAt) : at, inTime));
    });
    const [attempt] = await attemptsOf(user.id, id);
    if (attempt?.ranked) await post(user).catch(() => {}); // the leaderboard catches up the next time it is opened
    return { attempt };
  }

  async function abandon(user, id) {
    await find(user, id);
    await db.prepare("UPDATE practice_sessions SET status='abandoned', updated_at=? WHERE user_id=? AND id=? AND status='active'").run(now(), user.id, id);
    return { ended: true };
  }

  /* ---------- work done offline ---------- */

  async function sync(user, input = {}) {
    const list = (value, max) => (Array.isArray(value) ? value : []).slice(0, max).filter(item => item && typeof item === "object");
    const at = now(), skipped = [];
    for (const item of list(input.attempts, 50)) {
      const pairs = (Array.isArray(item.answers) ? item.answers : []).slice(0, 100).filter(Array.isArray);
      const ids = pairs.map(pair => pair[0]);
      const submittedAt = Number.isSafeInteger(item.at) ? Math.min(item.at, at) : at;
      /* A question this server doesn't have can't be marked here, so that attempt stays on the device. */
      if (!ID.test(item.id) || !ids.length || new Set(ids).size !== ids.length || ids.some(id => !bank.has(id)) || submittedAt < at - 400 * DAY) { skipped.push(String(item.id).slice(0, 64)); continue; }
      const subjects = new Set(ids.map(id => bank.get(id).subject));
      const duration = Number.isSafeInteger(item.durationMs) ? Math.min(Math.max(item.durationMs, 0), 7 * DAY) : 0;
      await together(() => record(user.id, { id: item.id, mode: MODES.includes(item.mode) ? item.mode : "set", label: clean(item.label, 120) || "Practice", subject: subjects.size === 1 ? [...subjects][0] : "",
        ids, answers: cleanAnswers(Object.fromEntries(pairs), ids), startedAt: submittedAt - duration, submittedAt, verified: false, ranked: false }));
    }
    for (const item of list(input.bookmarks, 300)) {
      if (!bank.has(item.id)) continue;
      if (item.on === true) await db.prepare("INSERT INTO practice_bookmarks VALUES (?,?,?) ON CONFLICT(user_id, question_id) DO NOTHING").run(user.id, item.id, at);
      else if (item.on === false) await db.prepare("DELETE FROM practice_bookmarks WHERE user_id=? AND question_id=?").run(user.id, item.id);
    }
    for (const item of list(input.reviews, 300)) {
      if (!bank.has(item.id) || typeof item.understood !== "boolean") continue;
      await db.prepare("UPDATE practice_mistakes SET status=?, reviewed_at=? WHERE user_id=? AND question_id=?").run(item.understood ? "understood" : "review", item.understood ? at : null, user.id, item.id);
    }
    return { ...await state(user), skipped };
  }

  /* ---------- school leaderboard ---------- */

  /* Weeks start on Monday, Lagos time. */
  function week() {
    const today = Date.parse(lagosDay(now()) + "T00:00:00Z"), monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
    return { day: new Date(monday).toISOString().slice(0, 10), from: monday - 3_600_000 };
  }

  async function places(user) {
    const mine = await tenancy.withContext({ userId: user.id }, tx => rows(tx, sql`SELECT id, school_id FROM gradepath.students WHERE user_id = ${user.id} AND status = 'active' ORDER BY id`));
    const out = [];
    for (const s of mine) {
      const place = await tenancy.withContext({ userId: user.id, schoolId: s.school_id, portal: true }, tx => one(tx, sql`SELECT sc.name AS school, sc.status, m.nickname, m.joined_at,
          (SELECT c.id FROM gradepath.enrolments e JOIN gradepath.terms t ON t.session_id = e.session_id AND t.is_current AND t.school_id = e.school_id JOIN gradepath.classes c ON c.id = e.class_id WHERE e.student_id = ${s.id} LIMIT 1) AS class_id,
          (SELECT c.name FROM gradepath.enrolments e JOIN gradepath.terms t ON t.session_id = e.session_id AND t.is_current AND t.school_id = e.school_id JOIN gradepath.classes c ON c.id = e.class_id WHERE e.student_id = ${s.id} LIMIT 1) AS class_name
        FROM gradepath.schools sc LEFT JOIN gradepath.practice_board_members m ON m.school_id = sc.id AND m.student_id = ${s.id} AND m.user_id = ${user.id} WHERE sc.id = ${s.school_id}`));
      if (place?.status === "active") out.push({ studentId: s.id, schoolId: s.school_id, school: place.school, classId: place.class_id, className: place.class_name || "", nickname: place.nickname || "", joinedAt: num(place.joined_at) });
    }
    return out;
  }

  /* Copies this week's countable answers to the boards the student has joined. The first answer to a question is the
     one that counts, and only answers given after joining are shared, so leaving and rejoining never improves a score. */
  async function post(user, joined = null) {
    if (!tenancy) return;
    const boards = (joined || await places(user)).filter(p => p.joinedAt !== null);
    if (!boards.length) return;
    const { day, from } = week();
    const answers = await db.prepare(`SELECT x.question_id, x.subject, x.correct, a.submitted_at FROM practice_answers x JOIN practice_attempts a ON a.user_id = x.user_id AND a.id = x.attempt_id
      WHERE a.user_id=? AND a.ranked=1 AND a.submitted_at>=? ORDER BY a.submitted_at, a.id, x.position`).all(user.id, from);
    const first = new Map();
    for (const answer of answers) if (!first.has(answer.question_id)) first.set(answer.question_id, answer);
    for (const board of boards) {
      const share = [...first.values()].filter(a => a.submitted_at > board.joinedAt);
      if (share.length) await tenancy.withContext({ userId: user.id, schoolId: board.schoolId, portal: true }, tx => tx.execute(sql`INSERT INTO gradepath.practice_board_answers(school_id, student_id, week, question_id, subject, correct, at)
        VALUES ${sql.join(share.map(a => sql`(${board.schoolId}, ${board.studentId}, ${day}, ${a.question_id}, ${a.subject}, ${a.correct}, ${a.submitted_at})`), sql`, `)} ON CONFLICT DO NOTHING`));
    }
  }

  async function leaderboard(user, { studentId = "", scope = "school" } = {}) {
    if (!tenancy) return { available: false, schools: [] };
    const mine = await places(user);
    await post(user, mine);
    const { day } = week(), at = mine.find(p => p.studentId === studentId) || mine[0];
    const schools = mine.map(p => ({ studentId: p.studentId, school: p.school, className: p.className, nickname: p.nickname, joined: p.joinedAt !== null }));
    if (!at) return { available: true, week: day, schools };
    const wide = scope === "class" && at.classId ? "class" : "school";
    // A student can't read classmates' records, so the server counts. The school comes from their own record, and only made-up names and totals go back.
    const list = (await tenancy.withContext({ userId: user.id, schoolId: at.schoolId, platform: true, portal: true }, tx => rows(tx, sql`SELECT m.nickname, m.user_id = ${user.id} AS me, count(b.question_id)::int AS answered, coalesce(sum(b.correct), 0)::int AS correct
      FROM gradepath.practice_board_members m JOIN gradepath.students s ON s.id = m.student_id AND s.user_id = m.user_id AND s.status = 'active'
      LEFT JOIN gradepath.practice_board_answers b ON b.school_id = m.school_id AND b.student_id = m.student_id AND b.week = ${day}
      WHERE m.school_id = ${at.schoolId} ${wide === "class" ? sql`AND EXISTS (SELECT 1 FROM gradepath.enrolments e JOIN gradepath.terms t ON t.session_id = e.session_id AND t.is_current AND t.school_id = e.school_id WHERE e.student_id = m.student_id AND e.class_id = ${at.classId})` : sql``}
      GROUP BY m.nickname, m.user_id ORDER BY correct DESC, answered, m.nickname`)));
    const ranked = list.filter(r => r.answered >= BOARD_MINIMUM), own = list.find(r => r.me);
    /* Most correct first; the same number correct from fewer questions ranks higher; exact ties share a place. */
    const placed = ranked.map(r => ({ rank: 1 + ranked.filter(o => o.correct > r.correct || (o.correct === r.correct && o.answered < r.answered)).length, nickname: r.nickname, correct: r.correct, answered: r.answered, me: r.me }));
    return { available: true, week: day, schools, studentId: at.studentId, scope: wide, minimum: BOARD_MINIMUM, answered: own?.answered || 0, members: list.length,
      board: placed.filter((r, i) => i < 50 || r.me) };
  }

  async function join(user, input = {}) {
    if (!tenancy) throw new AppError(503, "School leaderboards aren't switched on for this GradePath server yet.");
    const at = (await places(user)).find(p => p.studentId === String(input.studentId || ""));
    if (!at) throw new AppError(404, "Student record not found.");
    await tenancy.withContext({ userId: user.id, schoolId: at.schoolId, portal: true }, async tx => {
      if (input.join === false) { await tx.execute(sql`DELETE FROM gradepath.practice_board_members WHERE school_id = ${at.schoolId} AND student_id = ${at.studentId} AND user_id = ${user.id}`); return; }
      if (input.join !== true) throw new AppError(400, "Choose whether to join.");
      if (at.joinedAt !== null && input.newName !== true) return;
      const taken = new Set((await rows(tx, sql`SELECT nickname FROM gradepath.practice_board_members WHERE school_id = ${at.schoolId}`)).map(r => r.nickname));
      let nickname;
      do nickname = FIRST[randomInt(FIRST.length)] + " " + SECOND[randomInt(SECOND.length)] + " " + randomInt(10, 1000); while (taken.has(nickname));
      if (at.joinedAt !== null) await tx.execute(sql`UPDATE gradepath.practice_board_members SET nickname = ${nickname} WHERE school_id = ${at.schoolId} AND student_id = ${at.studentId} AND user_id = ${user.id}`);
      else {
        /* A record that has moved to another account starts again. */
        await tx.execute(sql`DELETE FROM gradepath.practice_board_members WHERE school_id = ${at.schoolId} AND student_id = ${at.studentId}`);
        const added = await one(tx, sql`INSERT INTO gradepath.practice_board_members(school_id, student_id, user_id, nickname, joined_at) VALUES (${at.schoolId}, ${at.studentId}, ${user.id}, ${nickname}, ${now()}) ON CONFLICT DO NOTHING RETURNING nickname`);
        if (!added) throw new AppError(409, "Couldn't join just now. Please try again.");
      }
    });
    return leaderboard(user, { studentId: at.studentId, scope: input.scope });
  }

  /* ---------- routes ---------- */

  async function route({ pathname, method, user, query, body, limit }) {
    const [, area = "", id = "", action = "", extra] = pathname.slice("/api/practice".length).split("/");
    if (extra !== undefined) return null;
    const key = method + " " + area + (id ? "/:id" : "") + (action ? "/" + action : "");
    const routes = {
      "GET ": async () => { await limit("practice-read-" + user.id, 120, 600_000); return state(user); },
      "POST sync": async () => { await limit("practice-sync-" + user.id, 120, 600_000); return sync(user, await body(400_000)); },
      "POST sessions": async () => { await limit("practice-start-" + user.id, 60, 3_600_000); return start(user, await body(20_000)); },
      "PUT sessions/:id": async () => { await limit("practice-save-" + user.id, 1200, 3_600_000); return save(user, id, await body(20_000)); },
      "DELETE sessions/:id": () => abandon(user, id),
      "POST sessions/:id/submit": async () => { await limit("practice-submit-" + user.id, 120, 3_600_000); return submit(user, id, await body(20_000)); },
      "GET leaderboard": async () => { await limit("practice-board-" + user.id, 120, 600_000); return leaderboard(user, { studentId: query.get("student") || "", scope: query.get("scope") || "" }); },
      "PUT leaderboard": async () => { await limit("practice-join-" + user.id, 20, 3_600_000); return join(user, await body(500)); }
    };
    if (!Object.hasOwn(routes, key)) return null;
    try { return await routes[key](); }
    catch (error) {
      if (errorCode(error) === "42P01") throw new AppError(503, "Saving practice to your account isn't switched on yet. Your work is safe on this device.");
      throw error;
    }
  }

  return { state, start, save, submit, abandon, sync, leaderboard, join, route };
}

/* For the account download. */
export async function exportPractice(db, userId) {
  try {
    const attempts = await db.prepare("SELECT id, mode, label, subject, total, answered, correct, started_at, submitted_at FROM practice_attempts WHERE user_id=? ORDER BY submitted_at").all(userId);
    const answers = await db.prepare("SELECT attempt_id, question_id, subject, topic, given, correct FROM practice_answers WHERE user_id=? ORDER BY attempt_id, position").all(userId);
    return { attempts, answers,
      bookmarks: await db.prepare("SELECT question_id, created_at FROM practice_bookmarks WHERE user_id=? ORDER BY created_at").all(userId),
      mistakes: await db.prepare("SELECT question_id, given, times_wrong, first_at, last_at, status FROM practice_mistakes WHERE user_id=? ORDER BY last_at").all(userId) };
  } catch (error) {
    if (errorCode(error) === "42P01") return null; // the hosted database hasn't had migration 013 yet
    throw error;
  }
}
