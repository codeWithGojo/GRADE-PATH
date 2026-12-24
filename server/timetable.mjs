// Rooms, periods, the term timetable (one per term, draft or published) and the school calendar.
// Clashes (class, teacher or room booked twice) are refused by unique rules in Postgres, so they can't slip through.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { rows, one, text, STAFF, guarded, day } from "./school-kit.mjs";
import { changes } from "./history.mjs";

export const WEEKDAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const EVENT_KINDS = ["term", "holiday", "exam", "event", "deadline"];
const CLASHES = {
  timetable_class_clash: "That class already has a lesson then.",
  timetable_teacher_clash: "That teacher is already teaching another class then.",
  timetable_room_clash: "That room is already in use then."
};

export function createTimetable(kit, guardians) {
  const { tenancy, now, newId } = kit;

  const LESSONS = sql`SELECT l.id, l.weekday, l.period_id, l.class_id, l.subject_id, l.teacher_id, l.room_id, c.name AS class_name, s.name AS subject_name, r.name AS room_name,
      coalesce(nullif(u.display_name, ''), split_part(u.email, '@', 1), '') AS teacher_name
    FROM gradepath.timetable_lessons l JOIN gradepath.classes c ON c.id = l.class_id JOIN gradepath.subjects s ON s.id = l.subject_id
    LEFT JOIN gradepath.rooms r ON r.id = l.room_id LEFT JOIN gradepath.users u ON u.id = l.teacher_id`;
  const lesson = l => ({ id: l.id, weekday: l.weekday, periodId: l.period_id, classId: l.class_id, className: l.class_name, subjectId: l.subject_id,
    subject: l.subject_name, teacherId: l.teacher_id, teacher: l.teacher_name, roomId: l.room_id, room: l.room_name || "" });
  const periodsIn = async tx => (await rows(tx, sql`SELECT id, position, label, to_char(starts_at, 'HH24:MI') AS starts, to_char(ends_at, 'HH24:MI') AS ends, is_break
    FROM gradepath.timetable_periods WHERE school_id = gradepath.tenant_school() ORDER BY position`))
    .map(p => ({ id: p.id, position: p.position, label: p.label, starts: p.starts, ends: p.ends, isBreak: p.is_break }));

  const view = (user, schoolId, { termId, classId = "", teacherId = "" } = {}) => tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
    await tenancy.needModule(tx, "timetable");
    const term = await kit.needTerm(tx, termId);
    const table = await one(tx, sql`SELECT id, status, published_at FROM gradepath.timetables WHERE term_id = ${term.id}`);
    const canEdit = access.can("timetable.manage");
    const wanted = teacherId === "me" ? user.id : clean(teacherId, 64);
    // Teachers see drafts only if they edit the timetable.
    const list = table && (canEdit || table.status === "published") ? await rows(tx, sql`${LESSONS} WHERE l.timetable_id = ${table.id}
      AND (${classId} = '' OR l.class_id = ${classId}) AND (${wanted} = '' OR l.teacher_id = ${wanted}) ORDER BY l.weekday, c.name LIMIT 5000`) : [];
    const rooms = await rows(tx, sql`SELECT id, name, capacity, status FROM gradepath.rooms WHERE school_id = ${schoolId} ORDER BY name`);
    return { termId: term.id, status: table?.status ?? "none", canEdit, periods: await periodsIn(tx), rooms, lessons: list.map(lesson) };
  });

  async function addRoom(user, schoolId, input = {}) {
    const name = text(input.name, 40), capacity = input.capacity === "" || input.capacity == null ? null : Number(input.capacity);
    if (!name) throw new AppError(400, "Name the room.");
    if (capacity !== null && !(Number.isInteger(capacity) && capacity > 0 && capacity <= 5000)) throw new AppError(400, "Room size is a whole number up to 5,000.");
    return kit.withPermission(user, schoolId, "timetable.manage", tx => guarded(async () => {
      const room = await one(tx, sql`INSERT INTO gradepath.rooms(id, school_id, name, capacity, created_at) VALUES (${newId()}, ${schoolId}, ${name}, ${capacity}, ${now()}) RETURNING id, name, capacity, status`);
      await kit.audit(tx, schoolId, user, "room.create", room.id, { name });
      return { room };
    }, { duplicate: "There's already a room with that name." }));
  }

  /* Replaces the school day. Periods used by lessons keep their id (matched by position) and can't be removed. */
  async function savePeriods(user, schoolId, input = {}) {
    const list = (Array.isArray(input.periods) ? input.periods : []).map((p, i) => ({ position: i + 1, label: text(p?.label, 30), starts: String(p?.starts || ""), ends: String(p?.ends || ""), isBreak: p?.isBreak === true }));
    if (!list.length || list.length > 20) throw new AppError(400, "Add 1 to 20 periods.");
    const time = /^([01]\d|2[0-3]):[0-5]\d$/;
    for (const [i, p] of list.entries()) {
      if (!p.label) throw new AppError(400, "Name period " + (i + 1) + ".");
      if (!time.test(p.starts) || !time.test(p.ends) || p.ends <= p.starts) throw new AppError(400, p.label + ": enter a start time and a later end time.");
      if (i && p.starts < list[i - 1].ends) throw new AppError(400, p.label + " starts before " + list[i - 1].label + " ends.");
    }
    return kit.withPermission(user, schoolId, "timetable.manage", tx => guarded(async () => {
      const taught = await one(tx, sql`SELECT p.label FROM gradepath.timetable_lessons l JOIN gradepath.timetable_periods p ON p.id = l.period_id
        WHERE p.school_id = ${schoolId} AND p.position IN (${sql.join([0, ...list.filter(p => p.isBreak).map(p => p.position)].map(n => sql`${n}`), sql`, `)}) LIMIT 1`);
      if (taught) throw new AppError(409, "Move the lessons out of " + taught.label + " before making it a break.");
      await tx.execute(sql`DELETE FROM gradepath.timetable_periods WHERE school_id = ${schoolId} AND position > ${list.length}`);
      for (const p of list) await tx.execute(sql`INSERT INTO gradepath.timetable_periods(id, school_id, position, label, starts_at, ends_at, is_break)
        VALUES (${newId()}, ${schoolId}, ${p.position}, ${p.label}, ${p.starts}::time, ${p.ends}::time, ${p.isBreak})
        ON CONFLICT (school_id, position) DO UPDATE SET label = excluded.label, starts_at = excluded.starts_at, ends_at = excluded.ends_at, is_break = excluded.is_break`);
      await kit.audit(tx, schoolId, user, "timetable.periods", schoolId, { count: list.length });
      return { periods: await periodsIn(tx) };
    }, { missing: "Lessons still use the periods you removed. Move those lessons first." }));
  }

  async function addLesson(user, schoolId, input = {}) {
    const weekday = Number(input.weekday);
    if (!WEEKDAYS[weekday] || !weekday) throw new AppError(400, "Choose a day.");
    return kit.withPermission(user, schoolId, "timetable.manage", tx => guarded(async () => {
      const term = await kit.needTerm(tx, input.termId);
      const { id } = await one(tx, sql`INSERT INTO gradepath.timetables(id, school_id, term_id, created_at, updated_at) VALUES (${newId()}, ${schoolId}, ${term.id}, ${now()}, ${now()})
        ON CONFLICT (school_id, term_id) DO UPDATE SET updated_at = excluded.updated_at RETURNING id`);
      const period = await one(tx, sql`SELECT is_break FROM gradepath.timetable_periods WHERE id = ${clean(input.periodId, 64)} AND school_id = ${schoolId}`);
      if (!period) throw new AppError(400, "Choose a period.");
      if (period.is_break) throw new AppError(400, "That period is a break.");
      const taught = await one(tx, sql`SELECT teacher_id FROM gradepath.class_subjects WHERE class_id = ${clean(input.classId, 64)} AND subject_id = ${clean(input.subjectId, 64)} AND school_id = ${schoolId}`);
      if (!taught) throw new AppError(400, "That class doesn't take that subject. Add it under Classes and subjects first.");
      const lessonId = newId();
      await tx.execute(sql`INSERT INTO gradepath.timetable_lessons(id, school_id, timetable_id, weekday, period_id, class_id, subject_id, teacher_id, room_id, created_at)
        VALUES (${lessonId}, ${schoolId}, ${id}, ${weekday}, ${clean(input.periodId, 64)}, ${clean(input.classId, 64)}, ${clean(input.subjectId, 64)}, ${taught.teacher_id}, ${clean(input.roomId, 64) || null}, ${now()})`);
      return { lesson: lesson(await one(tx, sql`${LESSONS} WHERE l.id = ${lessonId}`)) };
    }, { rules: CLASHES, missing: "Choose a class, subject and room of this school." }));
  }

  const removeLesson = (user, schoolId, id) => kit.withPermission(user, schoolId, "timetable.manage", async tx => {
    if (!await one(tx, sql`DELETE FROM gradepath.timetable_lessons WHERE id = ${String(id)} AND school_id = ${schoolId} RETURNING id`)) throw new AppError(404, "Lesson not found.");
    return { removed: true };
  });

  async function publish(user, schoolId, input = {}) {
    const published = input.status === "published";
    if (!published && input.status !== "draft") throw new AppError(400, "Choose publish or unpublish.");
    const result = await kit.withPermission(user, schoolId, "timetable.manage", async (tx, roles, access) => {
      access.needWide("timetable.manage"); // one timetable for the whole school
      const term = await kit.needTerm(tx, input.termId);
      const table = await one(tx, sql`SELECT t.id, (SELECT count(*)::int FROM gradepath.timetable_lessons l WHERE l.timetable_id = t.id) AS n FROM gradepath.timetables t WHERE t.term_id = ${term.id}`);
      if (!table?.n) throw new AppError(400, "Add lessons before publishing.");
      await tx.execute(sql`UPDATE gradepath.timetables SET status = ${published ? "published" : "draft"}, published_at = ${published ? now() : null}, published_by = ${published ? user.id : null}, updated_at = ${now()} WHERE id = ${table.id}`);
      let notified = 0;
      if (published) {
        const ids = (await rows(tx, sql`SELECT DISTINCT e.student_id FROM gradepath.enrolments e JOIN gradepath.timetable_lessons l ON l.class_id = e.class_id AND l.timetable_id = ${table.id} WHERE e.session_id = ${term.session_id}`)).map(r => r.student_id);
        const notice = { kind: "timetable", title: "The new timetable is ready", ref: "timetable:" + term.id };
        await kit.notifyStudents(tx, schoolId, ids, notice);
        notified = (await guardians.notifyGuardiansOf(tx, schoolId, ids, { kind: notice.kind, title: () => notice.title, body: t => "For " + t.full_name + ".", ref: t => notice.ref + ":" + t.student_id })).created;
      }
      await kit.audit(tx, schoolId, user, published ? "timetable.publish" : "timetable.unpublish", table.id, { lessons: table.n });
      return { status: published ? "published" : "draft", notified };
    });
    if (result.notified) await guardians.deliverPending({ limit: 100 });
    return result;
  }

  async function forClass(tx, classId) {
    if (!classId) return { periods: [], lessons: [] };
    const list = await rows(tx, sql`${LESSONS} JOIN gradepath.timetables tt ON tt.id = l.timetable_id AND tt.status = 'published' JOIN gradepath.terms t ON t.id = tt.term_id AND t.is_current
      WHERE l.class_id = ${classId} ORDER BY l.weekday`);
    return { periods: await periodsIn(tx), lessons: list.map(lesson).map(({ teacherId, ...rest }) => rest) };
  }

  /* ---------- calendar ---------- */

  const event = e => ({ id: e.id, kind: e.kind, title: e.title, detail: e.detail, startsOn: e.starts, endsOn: e.ends, audience: e.audience, classId: e.class_id, className: e.class_name || "" });
  const EVENTS = sql`SELECT e.id, e.kind, e.title, e.detail, e.starts_on::text AS starts, e.ends_on::text AS ends, e.audience, e.class_id, c.name AS class_name
    FROM gradepath.calendar_events e LEFT JOIN gradepath.classes c ON c.id = e.class_id WHERE e.school_id = gradepath.tenant_school()`;

  const calendar = (user, schoolId, { from, to } = {}) => tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
    await tenancy.needModule(tx, "calendar");
    const since = day(from) || "1970-01-01", until = day(to) || "9999-12-31";
    const list = await rows(tx, sql`${EVENTS} AND e.ends_on >= ${since} AND e.starts_on <= ${until} ORDER BY e.starts_on, e.title LIMIT 500`);
    const terms = await rows(tx, sql`SELECT t.id, t.number, t.starts_on::text AS starts, t.ends_on::text AS ends, s.name AS session_name FROM gradepath.terms t JOIN gradepath.academic_sessions s ON s.id = t.session_id
      WHERE t.starts_on IS NOT NULL AND t.ends_on IS NOT NULL AND t.ends_on >= ${since} AND t.starts_on <= ${until} ORDER BY t.starts_on`);
    const canEdit = access.can("calendar.manage");
    return { canEdit, events: list.map(event), terms: terms.map(t => ({ id: t.id, number: t.number, session: t.session_name, startsOn: t.starts, endsOn: t.ends })) };
  });

  function eventInput(input) {
    const title = text(input.title, 120), startsOn = day(input.startsOn, { required: true, name: "start date" }), endsOn = day(input.endsOn, { name: "end date" }) || startsOn;
    if (!EVENT_KINDS.includes(input.kind)) throw new AppError(400, "Choose what kind of date this is.");
    if (title.length < 2) throw new AppError(400, "Name the event.");
    if (endsOn < startsOn) throw new AppError(400, "The end date is before the start date.");
    return { kind: input.kind, title, detail: clean(input.detail, 1000), startsOn, endsOn, audience: input.audience === "staff" ? "staff" : "everyone", classId: clean(input.classId, 64) || null };
  }

  async function saveEvent(user, schoolId, id, input = {}) {
    const e = eventInput(input);
    return kit.withPermission(user, schoolId, "calendar.manage", tx => guarded(async () => {
      const eventId = id || newId(), shown = v => (({ kind, title, startsOn, endsOn, audience, classId }) => ({ kind, title, startsOn, endsOn, audience, classId }))(v);
      const before = id ? await one(tx, sql`SELECT kind, title, starts_on::text AS "startsOn", ends_on::text AS "endsOn", audience, class_id AS "classId" FROM gradepath.calendar_events WHERE id = ${String(id)} AND school_id = ${schoolId} FOR UPDATE`) : null;
      const saved = id ? await one(tx, sql`UPDATE gradepath.calendar_events SET kind = ${e.kind}, title = ${e.title}, detail = ${e.detail}, starts_on = ${e.startsOn}, ends_on = ${e.endsOn},
          audience = ${e.audience}, class_id = ${e.classId}, updated_at = ${now()} WHERE id = ${String(id)} AND school_id = ${schoolId} RETURNING id`)
        : await one(tx, sql`INSERT INTO gradepath.calendar_events(id, school_id, kind, title, detail, starts_on, ends_on, audience, class_id, created_by, created_at, updated_at)
          VALUES (${eventId}, ${schoolId}, ${e.kind}, ${e.title}, ${e.detail}, ${e.startsOn}, ${e.endsOn}, ${e.audience}, ${e.classId}, ${user.id}, ${now()}, ${now()}) RETURNING id`);
      if (!saved) throw new AppError(404, "Event not found.");
      await kit.audit(tx, schoolId, user, id ? "calendar.update" : "calendar.create", eventId, { title: e.title, ...changes(before, shown(e)) });
      return { event: event(await one(tx, sql`${EVENTS} AND e.id = ${eventId}`)) };
    }, { missing: "Choose a class of this school." }));
  }

  const removeEvent = (user, schoolId, id) => kit.withPermission(user, schoolId, "calendar.manage", async tx => {
    const gone = await one(tx, sql`DELETE FROM gradepath.calendar_events WHERE id = ${String(id)} AND school_id = ${schoolId} RETURNING id, title`);
    if (!gone) throw new AppError(404, "Event not found.");
    await kit.audit(tx, schoolId, user, "calendar.delete", gone.id, { title: gone.title });
    return { removed: true };
  });

  const upcoming = async (tx, today) => (await rows(tx, sql`${EVENTS} AND e.ends_on >= ${today} ORDER BY e.starts_on, e.title LIMIT 30`)).map(event);

  return { view, addRoom, savePeriods, addLesson, removeLesson, publish, forClass, calendar, saveEvent, removeEvent, upcoming };
}
