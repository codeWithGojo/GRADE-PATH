// Growth over time, for Super Admin: who joined, who used GradePath, who came back, and which schools went quiet.
// Counts and school names only. "Used" means something the server recorded: a practice test, a Study Pal question or an
// action in a school, centre or group. Reading, and work kept only on a phone, leave no record and so aren't counted.
import { sql } from "drizzle-orm";
import { guarded, inList, num, one, rows } from "./school-kit.mjs";
import { ownAction } from "./history.mjs";

const DAY = 86_400_000, HOUR = 3_600_000, MONTHS = 12, LATER = 3, QUIET = 30; // Nigeria is always one hour ahead of UTC
/* The last `count` months in Nigeria, oldest first, as { key, from }. */
export function monthsBack(at, count = MONTHS) {
  const here = new Date(at + HOUR), y = here.getUTCFullYear(), m = here.getUTCMonth();
  return Array.from({ length: count }, (_, i) => { const from = Date.UTC(y, m - count + 1 + i, 1); return { key: new Date(from).toISOString().slice(0, 7), from: from - HOUR }; });
}

export function createGrowth(tenancy, { now = () => Date.now() } = {}) {
  const used = since => sql`SELECT user_id, submitted_at AS at FROM gradepath.practice_attempts WHERE submitted_at >= ${since} UNION ALL SELECT user_id, started_at FROM gradepath.practice_sessions WHERE started_at >= ${since}
    UNION ALL SELECT user_id, created FROM gradepath.ai_uses WHERE created >= ${since} AND outcome = 'completed'
    UNION ALL SELECT actor_id, at FROM gradepath.audit_log WHERE at >= ${since} AND actor_id IS NOT NULL AND NOT ${ownAction(sql`action`)}`;

  return user => guarded(() => tenancy.asPlatform(user.id, async tx => {
    const at = now(), list = monthsBack(at), since = list[0].from, keys = list.map(m => m.key), by = found => new Map(found.map(r => [keys[r.month - 1], r.n]));
    // Which of the twelve months a moment falls in, 1 to 12, by comparing numbers: far quicker than turning every row into a date.
    const month = column => sql`width_bucket(${column}, ARRAY[${inList(list.map(m => m.from))}]::bigint[])`;
    const joined = by(await rows(tx, sql`SELECT ${month(sql`created`)} AS month, count(*)::int AS n FROM gradepath.users WHERE created >= ${since} GROUP BY 1`));
    const schoolsJoined = by(await rows(tx, sql`SELECT ${month(sql`created_at`)} AS month, count(*)::int AS n FROM gradepath.schools WHERE created_at >= ${since} GROUP BY 1`));
    const students = by(await rows(tx, sql`SELECT ${month(sql`created_at`)} AS month, count(*)::int AS n FROM gradepath.students WHERE created_at >= ${since} GROUP BY 1`));
    const schoolsUsed = by(await rows(tx, sql`SELECT ${month(sql`at`)} AS month, count(DISTINCT school_id)::int AS n FROM gradepath.audit_log WHERE at >= ${since} AND school_id IS NOT NULL AND actor_id IS NOT NULL AND NOT ${ownAction(sql`action`)} GROUP BY 1`));
    // One pass over what people did: people per month (cohort empty), and people per month for each month they joined.
    const back = await rows(tx, sql`WITH acts AS (SELECT DISTINCT user_id, ${month(sql`at`)} AS month FROM (${used(since)}) a)
      SELECT CASE WHEN grouping(c.cohort) = 1 THEN -1 ELSE c.cohort END AS cohort, a.month, count(*)::int AS n FROM acts a JOIN (SELECT id, ${month(sql`created`)} AS cohort FROM gradepath.users) c ON c.id = a.user_id
      GROUP BY GROUPING SETS ((a.month), (c.cohort, a.month))`);
    const active = new Map(back.map(r => [(keys[r.cohort - 1] ?? (r.cohort < 0 ? "" : "earlier")) + "/" + keys[r.month - 1], r.n]));
    const recent = await one(tx, sql`SELECT count(DISTINCT user_id) FILTER (WHERE at > ${at - 30 * DAY})::int AS now, count(DISTINCT user_id) FILTER (WHERE at <= ${at - 30 * DAY})::int AS before FROM (${used(at - 60 * DAY)}) a`);
    const quiet = await rows(tx, sql`SELECT s.id, s.name, s.created_at, l.at, count(*) OVER ()::int AS total FROM gradepath.schools s
      LEFT JOIN LATERAL (SELECT max(at) AS at FROM gradepath.audit_log WHERE school_id = s.id AND actor_id IS NOT NULL AND NOT ${ownAction(sql`action`)}) l ON true
      WHERE s.status = 'active' AND coalesce(l.at, s.created_at) < ${at - QUIET * DAY} ORDER BY coalesce(l.at, s.created_at), s.id LIMIT 20`);
    return {
      months: keys.map(key => ({ month: key, joined: joined.get(key) || 0, active: active.get("/" + key) || 0, students: students.get(key) || 0, schools: schoolsJoined.get(key) || 0, activeSchools: schoolsUsed.get(key) || 0 })),
      // Months that haven't come yet are null. The current month is still counting.
      cohorts: keys.map((key, i) => ({ month: key, joined: joined.get(key) || 0, back: Array.from({ length: LATER }, (_, n) => i + n + 1 < keys.length ? active.get(key + "/" + keys[i + n + 1]) || 0 : null) })).filter(c => c.joined),
      recent: { people: recent.now, before: recent.before }, thisMonth: keys.at(-1),
      quiet: { days: QUIET, total: quiet[0]?.total ?? 0, schools: quiet.map(s => ({ id: s.id, name: s.name, lastAt: num(s.at), createdAt: num(s.created_at) })) }
    };
  }));
}
