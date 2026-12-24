// Staff leave and teaching workload (migration 020). Staff ask for leave; whoever manages leave for them decides, never themselves.
// A reason for leave can be personal, so only those two see it. The database enforces the same rules again.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { STAFF, rows, one, num, text, guarded, day, lagosDay, staffName } from "./school-kit.mjs";

const RULES = {
  leave_requests_two_people: "You can't decide on your own leave. Someone else has to.",
  leave_requests_overlap: "You already have leave in those days.",
  leave_requests_weekend: "Those days are a weekend. Leave is counted from Monday to Friday.",
  leave_requests_dates: "Leave ends on or after the day it starts, and lasts at most a year.",
  leave_already_decided: "This was already decided. Refresh.",
  leave_types_name: "That kind of leave already exists."
};
const kept = (work, options = {}) => guarded(work, { rules: RULES, missing: "Choose a kind of leave.", ...options })
  .catch(error => { if (error instanceof AppError && error.message === RULES.leave_already_decided) error.status = 409; throw error; });

export function createLeave(kit) {
  const { tenancy, now, newId } = kit;
  const inHr = (user, schoolId, work) => tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => { await tenancy.needModule(tx, "hr"); return work(tx, roles, access); });
  const LIST = sql`SELECT r.id, r.user_id, r.type_id, r.starts_on::text AS starts_on, r.ends_on::text AS ends_on, gradepath.weekdays_between(r.starts_on, r.ends_on) AS days, r.reason, r.status, r.requested_at, r.decided_by, r.decided_at, r.decision_note,
      t.name AS type, t.paid, t.days_a_year, ${staffName(sql`r.user_id`)} AS who, ${staffName(sql`r.decided_by`)} AS decider, p.campus_id, p.department_id
    FROM gradepath.leave_requests r JOIN gradepath.leave_types t ON t.id = r.type_id LEFT JOIN gradepath.staff_profiles p ON p.school_id = r.school_id AND p.user_id = r.user_id`;
  const shape = (r, user, access) => {
    const manages = r.user_id !== user.id && access.covers("leave.manage", r.campus_id, r.department_id);
    return { id: r.id, userId: r.user_id, who: r.who, mine: r.user_id === user.id, typeId: r.type_id, type: r.type, paid: r.paid, startsOn: r.starts_on, endsOn: r.ends_on, days: r.days, reason: r.reason, status: r.status, askedAt: num(r.requested_at),
      decidedBy: r.decided_at ? r.decider || "A former member of staff" : "", decidedAt: num(r.decided_at), note: r.decision_note,
      can: { decide: manages && r.status === "pending", callOff: manages && r.status === "approved", cancel: r.user_id === user.id && r.status === "pending" } };
  };
  /* Working days taken or asked for in one calendar year, by person and kind of leave. */
  const usedIn = (tx, year, userIds) => rows(tx, sql`SELECT r.user_id, r.type_id, coalesce(sum(n) FILTER (WHERE r.status = 'approved'), 0)::int AS taken, coalesce(sum(n) FILTER (WHERE r.status = 'pending'), 0)::int AS waiting
    FROM gradepath.leave_requests r CROSS JOIN LATERAL gradepath.weekdays_between(greatest(r.starts_on, ${year + "-01-01"}::date), least(r.ends_on, ${year + "-12-31"}::date)) n
    WHERE r.status IN ('approved', 'pending') AND r.starts_on <= ${year + "-12-31"} AND r.ends_on >= ${year + "-01-01"} AND r.user_id IN (${sql.join(userIds.map(id => sql`${id}`), sql`, `)}) GROUP BY r.user_id, r.type_id`);
  const needRequest = async (tx, id) => {
    const r = await one(tx, sql`${LIST} WHERE r.id = ${String(id)}`);
    if (!r) throw new AppError(404, "Leave request not found.");
    return r;
  };

  const overview = (user, schoolId) => inHr(user, schoolId, async (tx, roles, access) => {
    const today = lagosDay(now()), year = today.slice(0, 4);
    const types = (await rows(tx, sql`SELECT id, name, days_a_year, paid FROM gradepath.leave_types WHERE status = 'active' ORDER BY name`)).map(t => ({ id: t.id, name: t.name, days: t.days_a_year, paid: t.paid }));
    const list = await rows(tx, sql`${LIST} WHERE r.status = 'pending' OR r.ends_on >= ${today}::date - 400 ORDER BY (r.status = 'pending') DESC, r.starts_on DESC, r.id LIMIT 300`);
    const used = await usedIn(tx, year, [...new Set([user.id, ...list.map(r => r.user_id)])]), left = (uid, t) => { const u = used.find(x => x.user_id === uid && x.type_id === t.id); return { taken: u?.taken ?? 0, waiting: u?.waiting ?? 0, left: t.days === null ? null : t.days - (u?.taken ?? 0) }; };
    const requests = list.map(r => ({ ...shape(r, user, access), ...(r.status === "pending" && r.user_id !== user.id && r.days_a_year !== null && r.starts_on.slice(0, 4) === year && { leftNow: left(r.user_id, { id: r.type_id, days: r.days_a_year }).left }) }));
    return { today, year, types, balances: types.map(t => ({ typeId: t.id, name: t.name, days: t.days, ...left(user.id, t) })), mine: requests.filter(r => r.mine), team: requests.filter(r => !r.mine),
      awayToday: requests.filter(r => !r.mine && r.status === "approved" && r.startsOn <= today && r.endsOn >= today).length, can: { manage: access.can("leave.manage"), setTypes: access.wide("leave.manage") } };
  });

  /* Leave this person can decide on now, or asked for and still waits. leftNow: days that person has left this year. */
  async function pending(tx, user, access) {
    const year = lagosDay(now()).slice(0, 4), list = (await rows(tx, sql`${LIST} WHERE r.school_id = gradepath.tenant_school() AND r.status = 'pending' ORDER BY r.requested_at, r.id LIMIT 500`)).map(r => ({ r, item: shape(r, user, access) })).filter(({ item }) => item.mine || item.can.decide);
    const used = list.length ? await usedIn(tx, year, [...new Set(list.map(({ r }) => r.user_id))]) : [];
    return list.map(({ r, item: { can, who, ...item } }) => ({ ...item, title: who, askedBy: who, can: { approve: can.decide, cancel: can.cancel },
      ...(r.days_a_year !== null && r.starts_on.slice(0, 4) === year && { leftNow: r.days_a_year - (used.find(u => u.user_id === r.user_id && u.type_id === r.type_id)?.taken ?? 0) }) }));
  }

  async function ask(user, schoolId, input = {}) {
    const startsOn = day(input.startsOn, { required: true, name: "first day" }), endsOn = day(input.endsOn, { name: "last day" }) || startsOn, today = lagosDay(now());
    if (endsOn < startsOn) throw new AppError(400, "The last day is before the first day.");
    if (startsOn < lagosDay(now() - 60 * 86_400_000)) throw new AppError(400, "Leave can be recorded up to 60 days back.");
    if (startsOn.slice(0, 4) > String(Number(today.slice(0, 4)) + 1)) throw new AppError(400, "Ask for leave in this year or the next.");
    return inHr(user, schoolId, (tx, roles, access) => kept(async () => {
      const id = newId();
      await tx.execute(sql`INSERT INTO gradepath.leave_requests(id, school_id, user_id, type_id, starts_on, ends_on, reason, requested_at) VALUES (${id}, ${schoolId}, ${user.id}, ${clean(input.typeId, 64)}, ${startsOn}, ${endsOn}, ${clean(input.reason, 400)}, ${now()})`);
      await kit.audit(tx, schoolId, user, "leave.request", id, { startsOn, endsOn }); // the kind and reason stay out of the log
      return { request: shape(await needRequest(tx, id), user, access) };
    }));
  }
  const decide = async (user, schoolId, id, input = {}) => {
    const status = { approve: "approved", reject: "rejected", call_off: "cancelled" }[input.decision], note = clean(input.note, 400);
    if (!status) throw new AppError(400, "Choose approve or reject.");
    if (status !== "approved" && note.length < 3) throw new AppError(400, "Say why, in a few words.");
    return kit.withPermission(user, schoolId, "leave.manage", (tx, roles, access) => kept(async () => {
      const r = await needRequest(tx, id), { can } = shape(r, user, access);
      if (r.user_id === user.id) throw new AppError(403, RULES.leave_requests_two_people);
      if (!(status === "cancelled" ? can.callOff : can.decide)) throw new AppError(409, RULES.leave_already_decided);
      if (!await one(tx, sql`UPDATE gradepath.leave_requests SET status = ${status}, decided_by = ${user.id}, decided_at = ${now()}, decision_note = ${note} WHERE id = ${r.id} AND status = ${r.status} RETURNING id`)) throw new AppError(409, RULES.leave_already_decided);
      await kit.audit(tx, schoolId, user, "leave." + input.decision, r.id, { who: r.who, startsOn: r.starts_on, endsOn: r.ends_on });
      return { request: shape(await needRequest(tx, r.id), user, access) };
    }));
  };
  const cancel = (user, schoolId, id) => inHr(user, schoolId, (tx, roles, access) => kept(async () => {
    const r = await needRequest(tx, id);
    if (!shape(r, user, access).can.cancel) throw new AppError(409, "You can only cancel your own request, before it is decided. After that, ask whoever approved it.");
    await tx.execute(sql`UPDATE gradepath.leave_requests SET status = 'cancelled', decided_at = ${now()} WHERE id = ${r.id}`);
    await kit.audit(tx, schoolId, user, "leave.cancel", r.id, {});
    return { cancelled: true };
  }));
  async function addTypes(user, schoolId, input = {}) {
    const list = (Array.isArray(input.types) ? input.types : [input]).slice(0, 20).map(t => ({ name: text(t?.name, 60), days: t?.days === undefined || t?.days === null || t?.days === "" ? null : Number(t.days), paid: t?.paid !== false }));
    if (!list.length || list.some(t => t.name.length < 2)) throw new AppError(400, "Name the kind of leave.");
    if (list.some(t => t.days !== null && (!Number.isInteger(t.days) || t.days < 1 || t.days > 366))) throw new AppError(400, "Days a year is a whole number from 1 to 366, or blank.");
    return tenancy.mayWide(user.id, schoolId, "leave.manage", tx => kept(async () => {
      for (const t of list) await tx.execute(sql`INSERT INTO gradepath.leave_types(id, school_id, name, days_a_year, paid, created_at) VALUES (${newId()}, ${schoolId}, ${t.name}, ${t.days}, ${t.paid}, ${now()})`);
      await kit.audit(tx, schoolId, user, "leave.type", "", { names: list.map(t => t.name).join(", ") });
      return { added: list.length };
    }));
  }
  const archiveType = (user, schoolId, id) => tenancy.mayWide(user.id, schoolId, "leave.manage", async tx => {
    const row = await one(tx, sql`UPDATE gradepath.leave_types SET status = 'archived' WHERE id = ${String(id)} AND status = 'active' RETURNING name`);
    if (!row) throw new AppError(404, "Kind of leave not found.");
    await kit.audit(tx, schoolId, user, "leave.type_archive", String(id), { name: row.name });
    return { archived: true };
  });

  /* What each person teaches this term, from the timetable, class subjects and courses. Counted, never typed. Without the permission
     people see only themselves. */
  const workload = (user, schoolId) => inHr(user, schoolId, async (tx, roles, access) => {
    const term = await kit.currentTerm(tx);
    const people = (await rows(tx, sql`SELECT DISTINCT m.user_id, ${staffName(sql`m.user_id`)} AS name, p.job_title, p.campus_id, p.department_id, c.name AS campus FROM gradepath.school_memberships m
        LEFT JOIN gradepath.staff_profiles p ON p.school_id = m.school_id AND p.user_id = m.user_id LEFT JOIN gradepath.campuses c ON c.id = p.campus_id
      WHERE m.school_id = ${schoolId} AND m.status = 'active' AND m.role IN ('owner', 'admin', 'teacher')`)).filter(p => p.user_id === user.id || access.covers("workload.view", p.campus_id, p.department_id));
    const subjects = await rows(tx, sql`SELECT cs.teacher_id AS id, count(*)::int AS subjects, count(DISTINCT cs.class_id)::int AS classes FROM gradepath.class_subjects cs JOIN gradepath.classes c ON c.id = cs.class_id AND c.status = 'active' WHERE cs.school_id = ${schoolId} AND cs.teacher_id IS NOT NULL GROUP BY 1`);
    const lessons = term ? await rows(tx, sql`SELECT l.teacher_id AS id, count(*)::int AS lessons, sum(extract(epoch FROM p.ends_at - p.starts_at) / 60)::int AS minutes, count(DISTINCT l.weekday)::int AS days FROM gradepath.timetable_lessons l JOIN gradepath.timetables t ON t.id = l.timetable_id
      JOIN gradepath.timetable_periods p ON p.id = l.period_id WHERE t.school_id = ${schoolId} AND t.term_id = ${term.id} AND l.teacher_id IS NOT NULL GROUP BY 1`) : [];
    const forms = await rows(tx, sql`SELECT form_teacher_id AS id, string_agg(name, ', ' ORDER BY name) AS names FROM gradepath.classes WHERE school_id = ${schoolId} AND status = 'active' AND form_teacher_id IS NOT NULL GROUP BY 1`);
    const courses = term ? await rows(tx, sql`SELECT o.lecturer_id AS id, count(*)::int AS courses, coalesce(sum(c.units), 0)::int AS units FROM gradepath.course_offerings o JOIN gradepath.courses c ON c.id = o.course_id WHERE o.school_id = ${schoolId} AND o.term_id = ${term.id} AND o.lecturer_id IS NOT NULL GROUP BY 1`) : [];
    const of = (list, id) => list.find(x => x.id === id);
    const staff = people.map(p => { const s = of(subjects, p.user_id), l = of(lessons, p.user_id), c = of(courses, p.user_id);
      return { userId: p.user_id, name: p.name, jobTitle: p.job_title || "", campus: p.campus || "", subjects: s?.subjects ?? 0, classes: s?.classes ?? 0, lessons: l?.lessons ?? 0, minutes: l?.minutes ?? 0, days: l?.days ?? 0, courses: c?.courses ?? 0, units: c?.units ?? 0, formClasses: of(forms, p.user_id)?.names ?? "" }; })
      .sort((a, b) => b.lessons - a.lessons || b.units - a.units || b.subjects - a.subjects || a.name.localeCompare(b.name));
    return { term: term ? term.name + ", " + term.session_name : "", all: access.can("workload.view"), hasTimetable: lessons.length > 0, staff };
  });

  return { overview, pending, ask, decide, cancel, addTypes, archiveType, workload };
}
