// Programmes, courses, course registration and course results (migration 016), for universities, polytechnics, colleges
// of education and any school that teaches by course. Schools that teach by class and subject use server/academics.mjs.
// Who may do what, checked here for a clear message and again by the policies in the database:
//   programmes.manage   programmes, courses, what a programme takes, which courses run and who teaches them
//   courses.register    which programme a student is on, and their course registration
//   the lecturer        marks for their own courses; results.enter covers any course
//   results.publish     lock, publish and reopen a course's results
//   students            choose their own courses while registration is open; see only published results
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { APPROVAL_RULES, stagesIn, submissionFor } from "./approvals.mjs";
import { STAFF, rows, one, text, inList, textArray, guarded, day, lagosDay } from "./school-kit.mjs";
import { changes, markChanges } from "./history.mjs";
import { awardFor, defaultAwards, gradeFor, REPEAT_RULES, round2, transcript } from "./results-calc.mjs";

const CODE = /^[A-Z0-9][A-Z0-9 /-]{1,11}$/;
const STATUS = ["active", "archived"];
const code = value => clean(value, 20).toUpperCase().replace(/\s+/g, " ").trim();
const whole = (value, least, most, message) => {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < least || n > most) throw new AppError(400, message);
  return n;
};
/* Nobody can save marks or registrations once a course is locked: the database refuses, whatever the screen shows. */
const locked = work => work().catch(error => {
  if ((error?.code ?? error?.cause?.code) === "55000") throw new AppError(409, "Results for this course are locked or waiting for approval.");
  throw error;
});

export function createProgrammes(kit, academics) {
  const { tenancy, now, newId } = kit;
  const inModule = (user, schoolId, work) => tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => { await tenancy.needModule(tx, "programmes"); return work(tx, access); });
  /* Marks belong to core permissions, so switching the module off is checked on its own. */
  const mayInModule = (user, schoolId, permission, work) => tenancy.may(user.id, schoolId, permission, async (tx, roles, access) => { await tenancy.needModule(tx, "programmes"); return work(tx, access); });
  const department = async (tx, id) => {
    if (id && !await one(tx, sql`SELECT 1 AS ok FROM gradepath.departments WHERE id = ${id} AND status = 'active'`)) throw new AppError(400, "Choose a department of this school.");
    return id || null;
  };

  /* ---------- settings ---------- */

  async function settingsIn(tx) {
    const row = await one(tx, sql`SELECT s.kind, a.period_names, a.head_title, a.repeat_rule, a.award_classes, array(SELECT gradepath.term_name(s.id, n) FROM generate_series(1, 3) n) AS names
      FROM gradepath.schools s LEFT JOIN gradepath.academic_settings a ON a.school_id = s.id WHERE s.id = gradepath.tenant_school()`);
    return { termNames: row.names, customTermNames: Boolean(row.period_names), headTitle: row.head_title || "Principal", repeatRule: row.repeat_rule || "all",
      awards: row.award_classes || defaultAwards(row.kind), customAwards: Boolean(row.award_classes) };
  }
  const getSettings = (user, schoolId) => tenancy.may(user.id, schoolId, "assessment.manage", tx => settingsIn(tx));

  /* An empty list of names or awards goes back to the usual ones for this kind of institution. */
  async function saveSettings(user, schoolId, input = {}) {
    const names = (Array.isArray(input.termNames) ? input.termNames : []).slice(0, 3).map(n => text(n, 30)), head = text(input.headTitle, 40) || null;
    const awards = (Array.isArray(input.awards) ? input.awards : []).slice(0, 10).map(a => ({ name: text(a?.name, 40), min: a?.min === "" || a?.min === null ? NaN : Number(a?.min) }));
    const repeatRule = input.repeatRule || "all", custom = names.some(Boolean);
    if (custom && (names.length !== 3 || names.some(n => !n))) throw new AppError(400, "Name all three terms, or leave all three empty.");
    if (custom && new Set(names.map(n => n.toLowerCase())).size !== 3) throw new AppError(400, "Two terms have the same name.");
    if (head && head.length < 2) throw new AppError(400, "Enter the title of the head of the school, like Principal or Rector.");
    if (!REPEAT_RULES.includes(repeatRule)) throw new AppError(400, "Choose how repeated courses count.");
    if (awards.some(a => !a.name || !(a.min >= 0 && a.min <= 10) || round2(a.min) !== a.min)) throw new AppError(400, "Give every award a name and the lowest CGPA that earns it.");
    if (new Set(awards.map(a => a.min)).size !== awards.length) throw new AppError(400, "Two awards start at the same CGPA.");
    awards.sort((a, b) => b.min - a.min);
    return tenancy.mayWide(user.id, schoolId, "assessment.manage", async tx => {
      const read = s => ({ terms: s.termNames, headTitle: s.headTitle, repeatRule: s.repeatRule, awards: s.awards.map(a => a.name + " from " + a.min) }), before = read(await settingsIn(tx));
      await guarded(() => tx.execute(sql`INSERT INTO gradepath.academic_settings(school_id, period_names, head_title, repeat_rule, award_classes, updated_by, updated_at)
        VALUES (${schoolId}, ${custom ? textArray(names) : null}, ${head}, ${repeatRule}, ${awards.length ? JSON.stringify(awards) : null}::jsonb, ${user.id}, ${now()})
        ON CONFLICT (school_id) DO UPDATE SET period_names = excluded.period_names, head_title = excluded.head_title, repeat_rule = excluded.repeat_rule, award_classes = excluded.award_classes,
          updated_by = excluded.updated_by, updated_at = excluded.updated_at`));
      await kit.audit(tx, schoolId, user, "academic_settings.save", schoolId, changes(before, read(await settingsIn(tx))));
      return settingsIn(tx);
    });
  }

  /* ---------- programmes and courses ---------- */

  const PROGRAMME = sql`SELECT p.id, p.department_id, p.name, p.code, p.award, p.levels, p.min_units, p.max_units, p.status,
    (SELECT count(*)::int FROM gradepath.student_programmes s WHERE s.programme_id = p.id AND s.status = 'active') AS students FROM gradepath.programmes p`;
  const programme = p => ({ id: p.id, departmentId: p.department_id, name: p.name, code: p.code, award: p.award, levels: p.levels, minUnits: p.min_units, maxUnits: p.max_units, status: p.status, students: p.students });
  const course = c => ({ id: c.id, departmentId: c.department_id, code: c.code, title: c.title, units: c.units, status: c.status });

  const catalogue = (user, schoolId) => inModule(user, schoolId, async (tx, access) => ({
    programmes: (await rows(tx, sql`${PROGRAMME} ORDER BY p.status, p.name`)).map(p => ({ ...programme(p), canManage: access.covers("programmes.manage", null, p.department_id), canPlace: access.can("courses.register") })),
    courses: (await rows(tx, sql`SELECT * FROM gradepath.courses ORDER BY status, code`)).map(c => ({ ...course(c), canManage: access.covers("programmes.manage", null, c.department_id) })),
    settings: await settingsIn(tx),
    can: { manage: access.can("programmes.manage"), register: access.can("courses.register"), window: access.wide("courses.register") }
  }));

  async function needProgramme(tx, id) {
    const row = await one(tx, sql`${PROGRAMME} WHERE p.id = ${String(id)}`);
    if (!row) throw new AppError(404, "Programme not found.");
    return row;
  }

  async function saveProgramme(user, schoolId, id, input = {}) {
    const name = text(input.name, 100), short = code(input.code), award = text(input.award, 40), status = input.status || "active";
    const levels = [...new Set((Array.isArray(input.levels) ? input.levels : []).map(l => text(l, 20)).filter(Boolean))];
    if (name.length < 2) throw new AppError(400, "Name the programme, like Computer Science.");
    if (!CODE.test(short)) throw new AppError(400, "Give the programme a short code of 2 to 12 letters or numbers, like CSC.");
    if (!levels.length || levels.length > 10) throw new AppError(400, "List the programme's levels in order, from 1 to 10 of them.");
    if (!STATUS.includes(status)) throw new AppError(400, "Unknown programme status.");
    const least = whole(input.minUnits, 0, 100, "Units a term are a whole number up to 100."), most = whole(input.maxUnits, 1, 100, "Units a term are a whole number up to 100.");
    if (least !== null && most !== null && least > most) throw new AppError(400, "The least units can't be more than the most.");
    return mayInModule(user, schoolId, "programmes.manage", (tx, access) => guarded(async () => {
      const before = id ? await needProgramme(tx, id) : null, departmentId = await department(tx, clean(input.departmentId, 64));
      if (before) access.needAt("programmes.manage", null, before.department_id);
      access.needAt("programmes.manage", null, departmentId);
      if (before) {
        const used = await one(tx, sql`SELECT level FROM (SELECT level FROM gradepath.programme_courses WHERE programme_id = ${before.id} UNION SELECT level FROM gradepath.student_programmes WHERE programme_id = ${before.id} AND status = 'active') l
          WHERE NOT (level = ANY (${textArray(levels)})) LIMIT 1`);
        if (used) throw new AppError(409, used.level + " still has courses or students. Move them before taking that level away.");
        if (status === "archived" && before.students) throw new AppError(409, "This programme still has " + before.students + " students.");
        await tx.execute(sql`UPDATE gradepath.programmes SET name = ${name}, code = ${short}, award = ${award}, levels = ${textArray(levels)}, min_units = ${least}, max_units = ${most}, department_id = ${departmentId}, status = ${status}, updated_at = ${now()} WHERE id = ${before.id}`);
      }
      const row = before?.id || newId();
      if (!before) await tx.execute(sql`INSERT INTO gradepath.programmes(id, school_id, department_id, name, code, award, levels, min_units, max_units, created_at, updated_at)
        VALUES (${row}, ${schoolId}, ${departmentId}, ${name}, ${short}, ${award}, ${textArray(levels)}, ${least}, ${most}, ${now()}, ${now()})`);
      await kit.audit(tx, schoolId, user, before ? "programme.update" : "programme.create", row, { name, ...changes(before && programme(before), { name, code: short, award, levels, minUnits: least, maxUnits: most, departmentId, status }) });
      return programme(await needProgramme(tx, row));
    }, { duplicate: "Another programme already uses that code." }));
  }

  async function saveCourse(user, schoolId, id, input = {}) {
    const title = text(input.title, 120), short = code(input.code), units = whole(input.units, 0, 30, "Credit units are a whole number from 0 to 30."), status = input.status || "active";
    if (!CODE.test(short)) throw new AppError(400, "Give the course a code of 2 to 12 letters or numbers, like CSC 101.");
    if (title.length < 2) throw new AppError(400, "Name the course.");
    if (units === null) throw new AppError(400, "Enter the course's credit units.");
    if (!STATUS.includes(status)) throw new AppError(400, "Unknown course status.");
    return mayInModule(user, schoolId, "programmes.manage", (tx, access) => guarded(async () => {
      const before = id ? await one(tx, sql`SELECT id, department_id, code, title, units, status FROM gradepath.courses WHERE id = ${String(id)} FOR UPDATE`) : null, departmentId = await department(tx, clean(input.departmentId, 64));
      if (id && !before) throw new AppError(404, "Course not found.");
      if (before) access.needAt("programmes.manage", null, before.department_id);
      access.needAt("programmes.manage", null, departmentId);
      const row = before?.id || newId();
      if (before) await tx.execute(sql`UPDATE gradepath.courses SET code = ${short}, title = ${title}, units = ${units}, department_id = ${departmentId}, status = ${status}, updated_at = ${now()} WHERE id = ${row}`);
      else await tx.execute(sql`INSERT INTO gradepath.courses(id, school_id, department_id, code, title, units, created_at, updated_at) VALUES (${row}, ${schoolId}, ${departmentId}, ${short}, ${title}, ${units}, ${now()}, ${now()})`);
      await kit.audit(tx, schoolId, user, before ? "course.update" : "course.create", row, { code: short, title, ...(before ? changes(course(before), { code: short, title, units, departmentId, status }) : { units }) });
      return { id: row, departmentId, code: short, title, units, status };
    }, { duplicate: "Another course already uses that code." }));
  }

  const planOf = async (tx, programmeId) => (await rows(tx, sql`SELECT c.id, c.code, c.title, c.units, pc.level, pc.term_number, pc.compulsory FROM gradepath.programme_courses pc JOIN gradepath.courses c ON c.id = pc.course_id
      WHERE pc.programme_id = ${programmeId} ORDER BY c.code`)).map(c => ({ courseId: c.id, code: c.code, title: c.title, units: c.units, level: c.level, termNumber: c.term_number, compulsory: c.compulsory }));

  const getProgramme = (user, schoolId, id) => inModule(user, schoolId, async (tx, access) => {
    const p = await needProgramme(tx, id);
    const canPlace = access.can("courses.register");
    return { ...programme(p), courses: await planOf(tx, p.id), canManage: access.covers("programmes.manage", null, p.department_id), canPlace,
      members: canPlace || access.can("students.view") || access.covers("results.view", null, p.department_id) ? (await rows(tx, sql`SELECT s.id, s.full_name, s.admission_no, sp.level FROM gradepath.student_programmes sp JOIN gradepath.students s ON s.id = sp.student_id
        WHERE sp.programme_id = ${p.id} AND sp.status = 'active' ORDER BY array_position(${textArray(p.levels)}, sp.level), s.full_name LIMIT 2000`)).map(s => ({ studentId: s.id, fullName: s.full_name, admissionNo: s.admission_no, level: s.level })) : [] };
  });

  /* { courseId, level, termNumber, compulsory } adds or changes one course; { courseId, remove: true } takes it off. */
  const planCourse = (user, schoolId, id, input = {}) => mayInModule(user, schoolId, "programmes.manage", (tx, access) => guarded(async () => {
    const p = await needProgramme(tx, id), courseId = clean(input.courseId, 64);
    access.needAt("programmes.manage", null, p.department_id);
    if (input.remove === true) await tx.execute(sql`DELETE FROM gradepath.programme_courses WHERE programme_id = ${p.id} AND course_id = ${courseId}`);
    else {
      const termNumber = Number(input.termNumber);
      if (!p.levels.includes(input.level)) throw new AppError(400, "Choose one of this programme's levels.");
      if (![1, 2, 3].includes(termNumber)) throw new AppError(400, "Choose when the course is taken.");
      if (!await one(tx, sql`SELECT 1 AS ok FROM gradepath.courses WHERE id = ${courseId} AND status = 'active'`)) throw new AppError(404, "Course not found.");
      await tx.execute(sql`INSERT INTO gradepath.programme_courses(school_id, programme_id, course_id, level, term_number, compulsory) VALUES (${schoolId}, ${p.id}, ${courseId}, ${input.level}, ${termNumber}, ${input.compulsory !== false})
        ON CONFLICT (programme_id, course_id) DO UPDATE SET level = excluded.level, term_number = excluded.term_number, compulsory = excluded.compulsory`);
    }
    await kit.audit(tx, schoolId, user, "programme.courses", p.id, { programme: p.name });
    return { courses: await planOf(tx, p.id) };
  }));

  /* ---------- students on a programme ---------- */

  const ids = value => [...new Set((Array.isArray(value) ? value : []).map(String))].slice(0, 1000);

  /* Puts students on a programme. Someone already on another one moves to this one; their old results stay theirs. */
  const place = (user, schoolId, id, input = {}) => mayInModule(user, schoolId, "courses.register", (tx, access) => guarded(async () => {
    const p = await needProgramme(tx, id), wanted = ids(input.studentIds);
    if (p.status !== "active") throw new AppError(409, "This programme is archived.");
    if (!wanted.length) throw new AppError(400, "Choose at least one student.");
    if (!p.levels.includes(input.level)) throw new AppError(400, "Choose one of this programme's levels.");
    const found = await rows(tx, sql`SELECT s.id, s.campus_id, sp.id AS placing, sp.programme_id, old.department_id AS old_department FROM gradepath.students s
      LEFT JOIN gradepath.student_programmes sp ON sp.student_id = s.id AND sp.status = 'active' LEFT JOIN gradepath.programmes old ON old.id = sp.programme_id WHERE s.id IN (${inList(wanted)}) AND s.status = 'active'`);
    if (found.length !== wanted.length) throw new AppError(404, "One of those students isn't an active student here.");
    const session = (await kit.currentTerm(tx))?.session_id ?? null;
    for (const s of found) {
      access.needAt("courses.register", s.campus_id, p.department_id);
      if (s.placing && s.programme_id === p.id) { await tx.execute(sql`UPDATE gradepath.student_programmes SET level = ${input.level}, updated_at = ${now()} WHERE id = ${s.placing}`); continue; }
      if (s.placing) {
        access.needAt("courses.register", s.campus_id, s.old_department);
        await tx.execute(sql`UPDATE gradepath.student_programmes SET status = 'withdrawn', updated_at = ${now()} WHERE id = ${s.placing}`);
      }
      await tx.execute(sql`INSERT INTO gradepath.student_programmes(id, school_id, student_id, programme_id, level, entry_session_id, started_at, updated_at) VALUES (${newId()}, ${schoolId}, ${s.id}, ${p.id}, ${input.level}, ${session}, ${now()}, ${now()})`);
    }
    await kit.audit(tx, schoolId, user, "programme.place", p.id, { programme: p.name, level: input.level, students: found.length });
    return { placed: found.length };
  }));

  /* Moves chosen students to another level, or marks them as having completed or left the programme. */
  const advance = (user, schoolId, id, input = {}) => mayInModule(user, schoolId, "courses.register", async (tx, access) => {
    const p = await needProgramme(tx, id), wanted = ids(input.studentIds), end = ["completed", "withdrawn"].includes(input.outcome) ? input.outcome : "";
    if (!wanted.length) throw new AppError(400, "Choose at least one student.");
    if (!end && !p.levels.includes(input.level)) throw new AppError(400, "Choose the level they are moving to.");
    const found = await rows(tx, sql`SELECT sp.id, s.campus_id FROM gradepath.student_programmes sp JOIN gradepath.students s ON s.id = sp.student_id WHERE sp.programme_id = ${p.id} AND sp.status = 'active' AND sp.student_id IN (${inList(wanted)})`);
    if (found.length !== wanted.length) throw new AppError(404, "One of those students isn't on this programme.");
    for (const s of found) access.needAt("courses.register", s.campus_id, p.department_id);
    await tx.execute(end ? sql`UPDATE gradepath.student_programmes SET status = ${end}, updated_at = ${now()} WHERE id IN (${inList(found.map(s => s.id))})`
      : sql`UPDATE gradepath.student_programmes SET level = ${input.level}, updated_at = ${now()} WHERE id IN (${inList(found.map(s => s.id))})`);
    await kit.audit(tx, schoolId, user, "programme.advance", p.id, { programme: p.name, to: end || input.level, students: found.length });
    return { moved: found.length };
  });

  /* ---------- courses running in a term ---------- */

  const OFFERING = sql`SELECT o.id, o.course_id, o.term_id, o.campus_id, o.lecturer_id, o.status, c.code, c.title, c.units, c.department_id, t.session_id, t.number AS term_number, gradepath.term_name(t.school_id, t.number) AS term_name, a.name AS session_name, m.name AS campus,
      coalesce(nullif(p.full_name, ''), nullif(u.display_name, ''), u.email) AS lecturer
    FROM gradepath.course_offerings o JOIN gradepath.courses c ON c.id = o.course_id JOIN gradepath.terms t ON t.id = o.term_id JOIN gradepath.academic_sessions a ON a.id = t.session_id JOIN gradepath.campuses m ON m.id = o.campus_id
      LEFT JOIN gradepath.users u ON u.id = o.lecturer_id LEFT JOIN gradepath.staff_profiles p ON p.user_id = o.lecturer_id AND p.school_id = o.school_id`;
  const offering = o => ({ id: o.id, courseId: o.course_id, code: o.code, title: o.title, units: o.units, term: o.term_name + ", " + o.session_name, termId: o.term_id, campusId: o.campus_id, campus: o.campus, lecturerId: o.lecturer_id, lecturer: o.lecturer || "", status: o.status });
  async function needOffering(tx, id) {
    const row = await one(tx, sql`${OFFERING} WHERE o.id = ${String(id)}`);
    if (!row) throw new AppError(404, "Course not found this term.");
    return row;
  }
  /* What this person may do with one course this term. */
  const rights = (user, access, o) => {
    const has = key => access.covers(key, o.campus_id, o.department_id), mine = o.lecturer_id === user.id;
    return { mine, manage: has("programmes.manage"), register: has("courses.register"), enter: mine || has("results.enter"), publish: has("results.publish"), view: mine || has("results.view") || has("results.review") || has("results.approve") || has("results.enter") || has("results.publish") };
  };

  const offerings = (user, schoolId, { termId } = {}) => inModule(user, schoolId, async (tx, access) => {
    const term = await kit.needTerm(tx, termId);
    const window = await one(tx, sql`SELECT opens_on::text AS opens, closes_on::text AS closes FROM gradepath.registration_windows WHERE term_id = ${term.id}`);
    // Counts come from registrations this person may see, so they are shown only where they are whole.
    const counts = new Map((await rows(tx, sql`SELECT r.offering_id, count(*)::int AS n FROM gradepath.course_registrations r JOIN gradepath.course_offerings o ON o.id = r.offering_id AND o.term_id = ${term.id} WHERE r.dropped_at IS NULL GROUP BY r.offering_id`)).map(r => [r.offering_id, r.n]));
    return {
      term: { id: term.id, name: term.name + ", " + term.session_name, number: term.number }, window: window ? { opensOn: window.opens, closesOn: window.closes } : null,
      offerings: (await rows(tx, sql`${OFFERING} WHERE o.term_id = ${term.id} ORDER BY c.code, m.name`)).map(o => { const can = rights(user, access, o); return { ...offering(o), can, students: can.view || can.register || can.manage ? counts.get(o.id) || 0 : null }; })
    };
  });

  async function lecturerFor(tx, schoolId, userId) {
    if (!userId) return null;
    if (!await one(tx, sql`SELECT 1 AS ok FROM gradepath.school_memberships WHERE school_id = ${schoolId} AND user_id = ${userId} AND status = 'active' AND role IN ('owner', 'admin', 'teacher') LIMIT 1`)) throw new AppError(400, "Choose a lecturer who is staff at this school.");
    return userId;
  }

  /* One course, or { planned: true }: every course that programmes take in this part of the year and isn't running yet. */
  const openOffering = (user, schoolId, input = {}) => mayInModule(user, schoolId, "programmes.manage", (tx, access) => guarded(async () => {
    const term = await kit.needTerm(tx, input.termId), campusId = clean(input.campusId, 64) || (await one(tx, sql`SELECT id FROM gradepath.campuses WHERE school_id = ${schoolId} AND is_default`)).id;
    if (!await one(tx, sql`SELECT 1 AS ok FROM gradepath.campuses WHERE id = ${campusId} AND status = 'active'`)) throw new AppError(400, "Choose a campus of this school.");
    const add = async (c, lecturerId) => {
      const id = newId();
      await tx.execute(sql`INSERT INTO gradepath.course_offerings(id, school_id, course_id, term_id, campus_id, lecturer_id, created_at, updated_at) VALUES (${id}, ${schoolId}, ${c.id}, ${term.id}, ${campusId}, ${lecturerId}, ${now()}, ${now()})`);
      return id;
    };
    if (input.planned === true) {
      const list = (await rows(tx, sql`SELECT c.id, c.department_id FROM gradepath.courses c WHERE c.status = 'active' AND EXISTS (SELECT 1 FROM gradepath.programme_courses pc JOIN gradepath.programmes p ON p.id = pc.programme_id AND p.status = 'active' WHERE pc.course_id = c.id AND pc.term_number = ${term.number})
        AND NOT EXISTS (SELECT 1 FROM gradepath.course_offerings o WHERE o.course_id = c.id AND o.term_id = ${term.id} AND o.campus_id = ${campusId})`)).filter(c => access.covers("programmes.manage", campusId, c.department_id));
      for (const c of list) await add(c, null);
      await kit.audit(tx, schoolId, user, "course.open", term.id, { courses: list.length });
      return { opened: list.length };
    }
    const c = await one(tx, sql`SELECT id, code, department_id FROM gradepath.courses WHERE id = ${clean(input.courseId, 64)} AND status = 'active'`);
    if (!c) throw new AppError(404, "Course not found.");
    access.needAt("programmes.manage", campusId, c.department_id);
    const id = await add(c, await lecturerFor(tx, schoolId, clean(input.lecturerId, 64)));
    await kit.audit(tx, schoolId, user, "course.open", id, { code: c.code });
    return offering(await needOffering(tx, id));
  }, { duplicate: "That course is already running at this campus this term." }));

  const setLecturer = (user, schoolId, id, input = {}) => mayInModule(user, schoolId, "programmes.manage", async (tx, access) => {
    const o = await needOffering(tx, id);
    access.needAt("programmes.manage", o.campus_id, o.department_id);
    const lecturerId = await lecturerFor(tx, schoolId, clean(input.lecturerId, 64));
    await tx.execute(sql`UPDATE gradepath.course_offerings SET lecturer_id = ${lecturerId}, updated_at = ${now()} WHERE id = ${o.id}`);
    await kit.audit(tx, schoolId, user, "course.lecturer", o.id, { code: o.code, ...changes({ lecturerId: o.lecturer_id }, { lecturerId }) });
    return offering(await needOffering(tx, o.id));
  });

  /* ---------- registration ---------- */

  const saveWindow = (user, schoolId, input = {}) => mayInModule(user, schoolId, "courses.register", (tx, access) => guarded(async () => {
    access.needWide("courses.register");
    const term = await kit.needTerm(tx, input.termId), opensOn = day(input.opensOn, { required: true, name: "opening date" }), closesOn = day(input.closesOn, { required: true, name: "closing date" });
    if (closesOn < opensOn) throw new AppError(400, "Registration must close after it opens.");
    const before = await one(tx, sql`SELECT opens_on::text AS opens, closes_on::text AS closes FROM gradepath.registration_windows WHERE term_id = ${term.id} FOR UPDATE`), after = { opens: opensOn, closes: closesOn };
    await tx.execute(sql`INSERT INTO gradepath.registration_windows(school_id, term_id, opens_on, closes_on, updated_by, updated_at) VALUES (${schoolId}, ${term.id}, ${opensOn}, ${closesOn}, ${user.id}, ${now()})
      ON CONFLICT (term_id) DO UPDATE SET opens_on = excluded.opens_on, closes_on = excluded.closes_on, updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
    await kit.audit(tx, schoolId, user, "registration.window", term.id, before ? changes(before, after) : after);
    return { opensOn, closesOn };
  }));

  /* Adds one student to these offerings of one term. The programme's unit limit holds for everyone, staff included. One
     student's registrations are handled one request at a time, so two at once can't slip past the limit. */
  async function register(tx, schoolId, userId, studentId, termId, offeringIds) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"registration:" + studentId}))`);
    const have = await rows(tx, sql`SELECT r.offering_id, r.dropped_at, o.course_id, c.units FROM gradepath.course_registrations r JOIN gradepath.course_offerings o ON o.id = r.offering_id JOIN gradepath.courses c ON c.id = o.course_id WHERE r.student_id = ${studentId} AND o.term_id = ${termId}`);
    const taking = have.filter(r => r.dropped_at === null), fresh = offeringIds.filter(id => !taking.some(r => r.offering_id === id));
    if (!fresh.length) return 0;
    const wanted = await rows(tx, sql`SELECT o.id, o.course_id, c.units, c.code FROM gradepath.course_offerings o JOIN gradepath.courses c ON c.id = o.course_id WHERE o.id IN (${inList(fresh)}) AND o.term_id = ${termId}`);
    if (wanted.length !== fresh.length) throw new AppError(404, "One of those courses isn't running this term.");
    const all = [...taking, ...wanted];
    const twice = wanted.find(w => all.some(r => r !== w && r.course_id === w.course_id));
    if (twice) throw new AppError(409, twice.code + " is already registered at another campus.");
    const limit = (await one(tx, sql`SELECT p.max_units FROM gradepath.student_programmes sp JOIN gradepath.programmes p ON p.id = sp.programme_id WHERE sp.student_id = ${studentId} AND sp.status = 'active'`))?.max_units;
    const units = all.reduce((sum, r) => sum + r.units, 0);
    if (limit && units > limit) throw new AppError(409, "That makes " + units + " units. This programme allows at most " + limit + " a term.");
    for (const w of wanted) {
      if (have.some(r => r.offering_id === w.id)) await tx.execute(sql`UPDATE gradepath.course_registrations SET dropped_at = NULL, registered_by = ${userId}, registered_at = ${now()} WHERE offering_id = ${w.id} AND student_id = ${studentId}`);
      else await tx.execute(sql`INSERT INTO gradepath.course_registrations(school_id, offering_id, student_id, registered_by, registered_at) VALUES (${schoolId}, ${w.id}, ${studentId}, ${userId}, ${now()})`);
    }
    return wanted.length;
  }
  const drop = (tx, offeringIds, studentIds) => tx.execute(sql`UPDATE gradepath.course_registrations SET dropped_at = ${now()} WHERE offering_id IN (${inList(offeringIds)}) AND student_id IN (${inList(studentIds)}) AND dropped_at IS NULL`);

  /* { studentIds } registers them for one course; { studentIds, remove: true } takes them off (any marks are kept but no longer count). */
  const registerFor = (user, schoolId, id, input = {}) => locked(() => mayInModule(user, schoolId, "courses.register", (tx, access) => guarded(async () => {
    const o = await needOffering(tx, id), wanted = ids(input.studentIds);
    access.needAt("courses.register", o.campus_id, o.department_id);
    if (!wanted.length) throw new AppError(400, "Choose at least one student.");
    if (o.status !== "open") throw new AppError(409, "Results for this course are locked. Ask for it to be reopened first.");
    if ((await one(tx, sql`SELECT count(*)::int AS n FROM gradepath.students WHERE id IN (${inList(wanted)}) AND status = 'active'`)).n !== wanted.length) throw new AppError(404, "One of those students isn't an active student here.");
    let changed = 0;
    if (input.remove === true) { await drop(tx, [o.id], wanted); changed = wanted.length; }
    else for (const studentId of wanted.sort()) changed += await register(tx, schoolId, user.id, studentId, o.term_id, [o.id]);
    await kit.audit(tx, schoolId, user, input.remove === true ? "course.drop" : "course.register", o.id, { code: o.code, students: changed });
    return { changed };
  })));

  /* Registers everyone at one level of a programme for its compulsory courses that are running at their campus this term. */
  const registerLevel = (user, schoolId, id, input = {}) => locked(() => mayInModule(user, schoolId, "courses.register", (tx, access) => guarded(async () => {
    const p = await needProgramme(tx, id), term = await kit.needTerm(tx, input.termId);
    if (!p.levels.includes(input.level)) throw new AppError(400, "Choose one of this programme's levels.");
    const students = await rows(tx, sql`SELECT s.id, s.campus_id FROM gradepath.student_programmes sp JOIN gradepath.students s ON s.id = sp.student_id AND s.status = 'active' WHERE sp.programme_id = ${p.id} AND sp.status = 'active' AND sp.level = ${input.level} ORDER BY s.id`);
    if (!students.length) throw new AppError(404, "No students at that level yet.");
    const running = await rows(tx, sql`SELECT o.id, o.campus_id, c.department_id FROM gradepath.programme_courses pc JOIN gradepath.course_offerings o ON o.course_id = pc.course_id AND o.term_id = ${term.id} AND o.status = 'open' AND NOT gradepath.course_awaiting(o.id) JOIN gradepath.courses c ON c.id = o.course_id
      WHERE pc.programme_id = ${p.id} AND pc.level = ${input.level} AND pc.term_number = ${term.number} AND pc.compulsory`);
    if (!running.length) throw new AppError(409, "None of that level's compulsory courses are running this term yet.");
    let registered = 0;
    for (const s of students) {
      const here = running.filter(o => o.campus_id === s.campus_id);
      for (const o of here) access.needAt("courses.register", o.campus_id, o.department_id);
      if (here.length) registered += await register(tx, schoolId, user.id, s.id, term.id, here.map(o => o.id));
    }
    await kit.audit(tx, schoolId, user, "course.register", p.id, { programme: p.name, level: input.level, students: students.length });
    return { students: students.length, registered };
  })));

  /* ---------- marks and results ---------- */

  const sheet = (user, schoolId, id) => inModule(user, schoolId, async (tx, access) => {
    const o = await needOffering(tx, id), can = rights(user, access, o);
    if (!can.view && !can.register && !can.manage) throw new AppError(403, "You don't teach this course.");
    const components = await academics.activeComponents(tx), approval = await submissionFor(tx, { offeringId: o.id });
    const students = await rows(tx, sql`SELECT s.id, s.full_name, s.admission_no, r.total, r.grade, r.points FROM gradepath.course_registrations g JOIN gradepath.students s ON s.id = g.student_id
      LEFT JOIN gradepath.course_results r ON r.offering_id = g.offering_id AND r.student_id = g.student_id WHERE g.offering_id = ${o.id} AND g.dropped_at IS NULL ORDER BY s.full_name`);
    const scores = can.view ? await rows(tx, sql`SELECT student_id, component_id, score FROM gradepath.course_scores WHERE offering_id = ${o.id}`) : [];
    const byStudent = new Map();
    for (const s of scores) (byStudent.get(s.student_id) ?? byStudent.set(s.student_id, {}).get(s.student_id))[s.component_id] = Number(s.score);
    return {
      ...offering(o), can, components, ready: components.reduce((sum, c) => sum + c.maxScore, 0) === 100, approval, needsApproval: (await stagesIn(tx)).length > 0, canEdit: can.enter && !approval && o.status === "open",
      students: students.map(s => ({ studentId: s.id, fullName: s.full_name, admissionNo: s.admission_no, scores: byStudent.get(s.id) || {}, result: s.total === null ? null : { total: Number(s.total), grade: s.grade, points: Number(s.points) } }))
    };
  });

  /* entries: [{ studentId, componentId, score }]; an empty score clears it. All or nothing. */
  const saveScores = (user, schoolId, id, input = {}) => locked(() => inModule(user, schoolId, async (tx, access) => {
    const entries = Array.isArray(input.entries) ? input.entries : [], o = await needOffering(tx, id);
    if (!rights(user, access, o).enter) throw new AppError(403, "Only this course's lecturer can enter these marks.");
    if (!entries.length) throw new AppError(400, "No marks to save.");
    if (entries.length > 3000) throw new AppError(400, "Save at most 3,000 marks at a time.");
    if (o.status !== "open") throw new AppError(409, "Results for this course are locked. Ask for it to be reopened first.");
    const components = new Map((await academics.activeComponents(tx)).map(c => [c.id, c]));
    if ([...components.values()].reduce((sum, c) => sum + c.maxScore, 0) !== 100) throw new AppError(400, "Set up the assessments (adding up to 100) before entering marks.");
    const taking = new Set((await rows(tx, sql`SELECT student_id FROM gradepath.course_registrations WHERE offering_id = ${o.id} AND dropped_at IS NULL`)).map(r => r.student_id));
    const held = [...new Set(entries.map(e => String(e?.studentId || "")))], after = new Map();
    const before = new Map((await rows(tx, sql`SELECT student_id, component_id, score FROM gradepath.course_scores WHERE offering_id = ${o.id} AND student_id IN (${inList(held)}) ORDER BY student_id, component_id FOR UPDATE`)).map(s => [s.student_id + "/" + s.component_id, Number(s.score)]));
    let saved = 0, cleared = 0;
    for (const [index, entry] of entries.entries()) {
      const at = "Entry " + (index + 1) + ": ", studentId = String(entry?.studentId || ""), c = components.get(String(entry?.componentId || ""));
      if (!taking.has(studentId)) throw new AppError(400, at + "that student isn't registered for " + o.code + ".");
      if (!c) throw new AppError(400, at + "unknown assessment.");
      if (entry.score === null || entry.score === "" || entry.score === undefined) { await tx.execute(sql`DELETE FROM gradepath.course_scores WHERE offering_id = ${o.id} AND student_id = ${studentId} AND component_id = ${c.id}`); after.set(studentId + "/" + c.id, null); cleared++; continue; }
      const score = Number(entry.score);
      if (!Number.isFinite(score) || score < 0 || score > c.maxScore || round2(score) !== score) throw new AppError(400, at + c.name + " is a number from 0 to " + c.maxScore + " (up to 2 decimal places).");
      await tx.execute(sql`INSERT INTO gradepath.course_scores(school_id, offering_id, student_id, component_id, score, updated_by, updated_at) VALUES (${schoolId}, ${o.id}, ${studentId}, ${c.id}, ${score}, ${user.id}, ${now()})
        ON CONFLICT (offering_id, student_id, component_id) DO UPDATE SET score = excluded.score, updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
      after.set(studentId + "/" + c.id, score);
      saved++;
    }
    await kit.audit(tx, schoolId, user, "scores.save", o.id, { course: o.code, saved, cleared, ...markChanges(before, after, new Map([...components].map(([id, c]) => [id, c.name]))) });
    return { saved, cleared };
  }));

  /* locked: marks stop changing. published: grades, points and units are worked out, kept, and shown to students.
     open: marks can change again, and published results are withdrawn. Publishing refuses while anyone has no marks at
     all, unless { missing: "fail" } says to give them 0. */
  const setStatus = (user, schoolId, id, input = {}) => mayInModule(user, schoolId, "results.publish", (tx, access) => guarded(async () => {
    const status = ["open", "locked", "published"].includes(input.status) ? input.status : "";
    if (!status) throw new AppError(400, "Choose lock, publish or reopen.");
    const o = await needOffering(tx, id);
    access.needAt("results.publish", o.campus_id, o.department_id);
    const before = (await one(tx, sql`SELECT status FROM gradepath.course_offerings WHERE id = ${o.id} FOR UPDATE`))?.status;
    if (before === status) return { status, students: 0 };
    if (before === "published" && status === "locked") throw new AppError(409, "These results are published. Reopen them first.");
    if (status === "published" && (await stagesIn(tx)).length && (await submissionFor(tx, { offeringId: o.id }))?.status !== "approved") throw new AppError(409, APPROVAL_RULES.results_not_approved);
    await tx.execute(sql`UPDATE gradepath.course_offerings SET status = ${status}, updated_at = ${now()} WHERE id = ${o.id}`);
    let students = 0;
    if (before === "published") await tx.execute(sql`DELETE FROM gradepath.course_results WHERE offering_id = ${o.id}`);
    if (status === "published") {
      const components = await academics.activeComponents(tx), { bands } = await academics.bandsFor(tx);
      if (components.reduce((sum, c) => sum + c.maxScore, 0) !== 100) throw new AppError(400, "The assessments must add up to 100 before results can be published.");
      if (bands.some(b => b.points === null || b.points === undefined)) throw new AppError(400, "Give every grade its points under Assessment and grades before publishing course results.");
      const totals = await rows(tx, sql`SELECT g.student_id, sum(s.score) AS total FROM gradepath.course_registrations g
        LEFT JOIN gradepath.course_scores s ON s.offering_id = g.offering_id AND s.student_id = g.student_id AND s.component_id IN (${inList(components.map(c => c.id))}) WHERE g.offering_id = ${o.id} AND g.dropped_at IS NULL GROUP BY g.student_id`);
      if (!totals.length) throw new AppError(409, "Nobody is registered for this course.");
      const missing = totals.filter(t => t.total === null).length;
      if (missing && input.missing !== "fail") throw new AppError(409, missing + (missing === 1 ? " student has" : " students have") + " no marks yet. Enter them, take them off the course, or publish with a mark of 0.");
      for (const t of totals) {
        const total = round2(Number(t.total ?? 0)), band = gradeFor(total, bands);
        await tx.execute(sql`INSERT INTO gradepath.course_results(school_id, offering_id, student_id, total, grade, points, units, published_at) VALUES (${schoolId}, ${o.id}, ${t.student_id}, ${total}, ${band.grade}, ${band.points}, ${o.units}, ${now()})`);
      }
      students = totals.length;
      await kit.notifyStudents(tx, schoolId, totals.map(t => t.student_id), { kind: "results", title: o.code + " results are ready", body: o.title + ", " + o.term_name + ", " + o.session_name + ". Open My school to see them.", ref: "course:" + o.id });
    }
    await kit.audit(tx, schoolId, user, "results." + status, o.id, { course: o.code, students });
    return { status, students };
  }));

  /* ---------- one student's academic record ---------- */

  async function recordOf(tx, studentId) {
    const settings = await settingsIn(tx);
    const at = await one(tx, sql`SELECT sp.level, sp.status, p.id, p.name, p.code, p.award, p.levels, p.min_units, p.max_units, p.department_id FROM gradepath.student_programmes sp JOIN gradepath.programmes p ON p.id = sp.programme_id
      WHERE sp.student_id = ${studentId} AND sp.status <> 'withdrawn' ORDER BY (sp.status = 'active') DESC, sp.started_at DESC LIMIT 1`);
    const results = (await rows(tx, sql`SELECT o.course_id, o.term_id, c.code, c.title, r.total, r.grade, r.points, r.units, gradepath.term_name(t.school_id, t.number) AS term_name, a.name AS session_name FROM gradepath.course_results r
      JOIN gradepath.course_offerings o ON o.id = r.offering_id JOIN gradepath.courses c ON c.id = o.course_id JOIN gradepath.terms t ON t.id = o.term_id JOIN gradepath.academic_sessions a ON a.id = t.session_id
      WHERE r.student_id = ${studentId} ORDER BY a.name, t.number, c.code`))
      .map(r => ({ courseId: r.course_id, termId: r.term_id, term: r.term_name + ", " + r.session_name, code: r.code, title: r.title, total: Number(r.total), grade: r.grade, points: Number(r.points), units: r.units }));
    const t = transcript(results, settings.repeatRule), plan = at ? await planOf(tx, at.id) : [], here = at ? at.levels.indexOf(at.level) : -1;
    // Still owed: compulsory courses failed at any time, or never taken from an earlier level.
    const owed = plan.filter(c => c.compulsory && !t.passed.includes(c.courseId) && (results.some(r => r.courseId === c.courseId) || at.levels.indexOf(c.level) < here));
    return {
      programme: at ? { id: at.id, name: at.name, code: at.code, award: at.award, level: at.level, levels: at.levels, minUnits: at.min_units, maxUnits: at.max_units, completed: at.status === "completed" } : null, departmentId: at?.department_id ?? null, plan,
      terms: t.terms.map(({ results: list, ...rest }) => ({ ...rest, name: list[0].term, results: list.map(({ term, termId, ...r }) => r) })),
      cgpa: t.cgpa, units: t.units, passedUnits: t.passedUnits, passed: t.passed, award: awardFor(t.cgpa, settings.awards), scale: Math.max(...(await academics.bandsFor(tx)).bands.map(b => b.points ?? 0)), repeatRule: settings.repeatRule,
      outstanding: owed.map(({ courseId, code: c, title, units, level }) => ({ courseId, code: c, title, units, level }))
    };
  }
  const shown = ({ departmentId, plan, passed, ...record }) => record;

  /* Staff with results.view for the student's campus and programme's department. Every course counts, whoever taught it. */
  const studentRecord = (user, schoolId, studentId) => mayInModule(user, schoolId, "results.view", async (tx, access) => {
    const s = await one(tx, sql`SELECT id, full_name, admission_no, campus_id FROM gradepath.students WHERE id = ${String(studentId)}`);
    if (!s) throw new AppError(404, "Student not found.");
    const record = await recordOf(tx, s.id);
    access.needAt("results.view", s.campus_id, record.departmentId);
    const school = await one(tx, sql`SELECT name FROM gradepath.schools WHERE id = ${schoolId}`);
    await kit.audit(tx, schoolId, user, "transcript.view", s.id);
    return { school: school.name, student: { id: s.id, fullName: s.full_name, admissionNo: s.admission_no }, ...shown(record) };
  });

  /* The student (or a linked guardian): published results, and the courses they can take this term. The caller has checked who they are. */
  async function forStudent(tx, studentId, { choose = false } = {}) {
    await tenancy.needModule(tx, "programmes");
    const record = await recordOf(tx, studentId), term = await kit.currentTerm(tx), out = { ...shown(record), registration: null };
    if (!term) return out;
    const window = await one(tx, sql`SELECT opens_on::text AS opens, closes_on::text AS closes FROM gradepath.registration_windows WHERE term_id = ${term.id}`), today = lagosDay(now());
    const running = await rows(tx, sql`SELECT o.id, o.course_id, CASE WHEN o.status = 'open' AND gradepath.course_awaiting(o.id) THEN 'locked' ELSE o.status END AS status, c.code, c.title, c.units, (g.student_id IS NOT NULL) AS registered FROM gradepath.course_offerings o JOIN gradepath.courses c ON c.id = o.course_id
      LEFT JOIN gradepath.course_registrations g ON g.offering_id = o.id AND g.student_id = ${studentId} AND g.dropped_at IS NULL WHERE o.term_id = ${term.id} AND (g.student_id IS NOT NULL OR o.campus_id = gradepath.student_campus(${studentId})) ORDER BY c.code`);
    const levels = record.programme?.levels || [], here = levels.indexOf(record.programme?.level);
    const open = Boolean(choose && record.programme && !record.programme.completed && window && window.opens <= today && today <= window.closes);
    out.registration = {
      termId: term.id, term: term.name + ", " + term.session_name, window: window ? { opensOn: window.opens, closesOn: window.closes } : null, open,
      courses: running.flatMap(o => {
        const planned = record.plan.find(c => c.courseId === o.course_id), level = planned ? levels.indexOf(planned.level) : -1;
        // Their own level, plus anything from an earlier level, except what they have already passed.
        const offered = planned && level <= here && !record.passed.includes(o.course_id);
        if (!o.registered && !(open && offered && o.status === "open")) return [];
        return [{ offeringId: o.id, code: o.code, title: o.title, units: o.units, registered: o.registered, fixed: o.status !== "open" || !planned, compulsory: Boolean(planned?.compulsory), carryOver: Boolean(planned && level < here) }];
      })
    };
    return out;
  }

  /* The student's whole choice for this term. Courses staff added outside the programme, or already locked, stay as they are. */
  const choose = (tx, schoolId, userId, studentId, input = {}) => locked(() => guarded(async () => {
    const { registration, programme: mine } = await forStudent(tx, studentId, { choose: true });
    if (!registration?.open) throw new AppError(409, "Course registration isn't open.");
    const wanted = [...new Set((Array.isArray(input.offeringIds) ? input.offeringIds : []).map(String))].slice(0, 60), free = registration.courses.filter(c => !c.fixed);
    if (wanted.some(id => !registration.courses.some(c => c.offeringId === id))) throw new AppError(400, "One of those courses isn't open to you.");
    const leaving = free.filter(c => c.registered && !wanted.includes(c.offeringId)).map(c => c.offeringId);
    if (leaving.length) await drop(tx, leaving, [studentId]);
    await register(tx, schoolId, userId, studentId, registration.termId, free.filter(c => wanted.includes(c.offeringId)).map(c => c.offeringId));
    const units = registration.courses.filter(c => c.fixed ? c.registered : wanted.includes(c.offeringId)).reduce((sum, c) => sum + c.units, 0);
    await kit.audit(tx, schoolId, { id: userId }, "course.choose", studentId, { units });
    return { units, belowMinimum: mine.minUnits !== null && units < mine.minUnits ? mine.minUnits : null };
  }));

  return { getSettings, saveSettings, catalogue, saveProgramme, getProgramme, planCourse, saveCourse, place, advance, registerLevel, offerings, openOffering, setLecturer, saveWindow, registerFor, sheet, saveScores, setStatus, studentRecord, recordFor: recordOf, forStudent, choose };
}
