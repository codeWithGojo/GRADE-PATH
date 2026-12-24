// Admissions: a public application form per school, document upload and checking, review, registration as a student
// (admission number, class, guardian link), and what happens later: promotion, class change, transfer out, graduation.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { rows, one, hash, num, text, inList, textArray, EMAIL, guarded, day, lagosDay, page, secretCode, normalCode } from "./school-kit.mjs";
import { changes } from "./history.mjs";
import { normalAdmission } from "./school-core.mjs";
import { CLASS_LEVELS } from "./tenancy-schema.mjs";

const RELATIONSHIPS = ["mother", "father", "guardian", "other"];
const MAX_DOCUMENTS = 6;
const COLUMNS = sql.raw("id, school_id, reference, full_name, gender, date_of_birth::text AS dob, level, previous_school, guardian_name, "
  + "guardian_email, guardian_phone, relationship, status, decision_note, student_id, created_at, reviewed_at");

const view = a => ({
  id: a.id, reference: a.reference, fullName: a.full_name, gender: a.gender, dateOfBirth: a.dob, level: a.level, previousSchool: a.previous_school,
  guardianName: a.guardian_name, guardianEmail: a.guardian_email, guardianPhone: a.guardian_phone, relationship: a.relationship,
  status: a.status, decisionNote: a.decision_note, studentId: a.student_id, createdAt: num(a.created_at), reviewedAt: num(a.reviewed_at)
});

export function createAdmissions(kit, guardians) {
  const { tenancy, now, newId } = kit;

  /* ---------- public side ---------- */

  async function schoolBySlug(slug) {
    // Reads two columns of one active school. Nothing else runs in this platform context.
    const school = await tenancy.withContext({ platform: true }, tx => one(tx, sql`SELECT id, name FROM gradepath.schools
      WHERE slug = ${clean(slug, 40).toLowerCase()} AND status = 'active'`));
    if (!school) throw new AppError(404, "We can't find that school.");
    return school;
  }

  async function publicForm(slug) {
    const school = await schoolBySlug(slug);
    const form = await tenancy.withContext({ schoolId: school.id }, tx => one(tx, sql`SELECT is_open AND gradepath.tenant_module('admissions') AS is_open, intro, levels FROM gradepath.admission_forms WHERE school_id = ${school.id}`));
    return { school: school.name, isOpen: Boolean(form?.is_open), intro: form?.is_open ? form.intro : "", levels: form?.is_open ? form.levels : [] };
  }

  async function apply(slug, input = {}) {
    const school = await schoolBySlug(slug);
    const fullName = text(input.fullName, 80), guardianName = text(input.guardianName, 80);
    const gender = String(input.gender || "").toUpperCase().slice(0, 1);
    const email = clean(input.guardianEmail, 120).toLowerCase(), phone = clean(input.guardianPhone, 20);
    const birth = day(input.dateOfBirth, { required: true, name: "date of birth" });
    if (fullName.length < 2) throw new AppError(400, "Enter the student's full name.");
    if (!["", "F", "M"].includes(gender)) throw new AppError(400, "Choose female, male or leave it blank.");
    if (birth >= lagosDay(now()) || birth < "1950-01-01") throw new AppError(400, "Check the date of birth.");
    if (guardianName.length < 2) throw new AppError(400, "Enter the parent or guardian's name.");
    if (!EMAIL.test(email)) throw new AppError(400, "Enter the parent or guardian's email address.");
    if (!/^\+?[0-9 ]{7,20}$/.test(phone)) throw new AppError(400, "Enter a phone number the school can call.");
    if (!RELATIONSHIPS.includes(input.relationship)) throw new AppError(400, "Choose how you're related to the student.");
    if (input.consent !== true) throw new AppError(400, "Tick the box to let the school use these details for the application.");
    const code = secretCode(), reference = "APP-" + secretCode(2).replace("-", "");
    return tenancy.withContext({ schoolId: school.id, credentialHash: hash(code) }, async tx => {
      const form = await one(tx, sql`SELECT is_open AND gradepath.tenant_module('admissions') AS is_open, levels FROM gradepath.admission_forms WHERE school_id = ${school.id}`);
      if (!form?.is_open) throw new AppError(409, "This school isn't taking applications right now.");
      if (!form.levels.includes(input.level)) throw new AppError(400, "Choose one of the classes on the list.");
      await guarded(() => tx.execute(sql`INSERT INTO gradepath.applications(id, school_id, reference, token_hash, full_name, gender, date_of_birth, level, previous_school,
          guardian_name, guardian_email, guardian_phone, relationship, consent_at, created_at, updated_at)
        VALUES (${newId()}, ${school.id}, ${reference}, ${hash(code)}, ${fullName}, ${gender}, ${birth}, ${input.level}, ${text(input.previousSchool, 120)},
          ${guardianName}, ${email}, ${phone}, ${input.relationship}, ${now()}, ${now()}, ${now()})`));
      await kit.audit(tx, school.id, null, "application.submit", reference);
      return { school: school.name, reference, code };
    });
  }

  /* The applicant's private code is their only key, so it always travels in the request body, never in an address. */
  async function mine(code) {
    const digest = hash(normalCode(code));
    const row = await tenancy.withContext({ credentialHash: digest }, tx => one(tx, sql`SELECT ${COLUMNS} FROM gradepath.applications WHERE token_hash = ${digest}`));
    if (!row) throw new AppError(404, "That application code isn't right. Check it and try again.");
    return { row, digest };
  }

  async function status(input = {}) {
    const { row, digest } = await mine(input.code);
    return tenancy.withContext({ schoolId: row.school_id, credentialHash: digest }, async tx => {
      const school = await one(tx, sql`SELECT name FROM gradepath.schools WHERE id = ${row.school_id}`);
      const files = await kit.filesFor(tx, "application", [row.id]);
      return {
        school: school.name, reference: row.reference, fullName: row.full_name, level: row.level, status: row.status,
        decisionNote: ["approved", "rejected", "registered"].includes(row.status) ? row.decision_note : "", submittedAt: num(row.created_at),
        canUpload: ["submitted", "reviewing"].includes(row.status) && files.length < MAX_DOCUMENTS,
        documents: files.map(({ id, name, label, size, verified }) => ({ id, name, label, size, verified }))
      };
    });
  }

  async function upload(input = {}) {
    const { row, digest } = await mine(input.code);
    if (!["submitted", "reviewing"].includes(row.status)) throw new AppError(409, "This application is closed to new documents.");
    return tenancy.withContext({ schoolId: row.school_id, credentialHash: digest }, async tx => {
      if ((await kit.filesFor(tx, "application", [row.id])).length >= MAX_DOCUMENTS) throw new AppError(409, "You can add up to " + MAX_DOCUMENTS + " documents.");
      return { document: await kit.saveFile(tx, row.school_id, null, { application: row.id }, input) };
    });
  }

  /* ---------- school side ---------- */

  const getForm = (user, schoolId) => kit.withPermission(user, schoolId, "admissions.manage", async tx => {
    const form = await one(tx, sql`SELECT is_open, intro, levels, number_prefix FROM gradepath.admission_forms WHERE school_id = ${schoolId}`);
    const school = await one(tx, sql`SELECT slug FROM gradepath.schools WHERE id = ${schoolId}`);
    return { isOpen: form?.is_open ?? false, intro: form?.intro ?? "", levels: form?.levels ?? [], numberPrefix: form?.number_prefix ?? "", slug: school.slug };
  });

  async function saveForm(user, schoolId, input = {}) {
    const levels = [...new Set(Array.isArray(input.levels) ? input.levels : [])].filter(level => CLASS_LEVELS.includes(level));
    const prefix = clean(input.numberPrefix, 12).toUpperCase();
    if (!/^[A-Z0-9/-]{0,12}$/.test(prefix)) throw new AppError(400, "The number prefix uses letters, digits, / or -.");
    if (input.isOpen === true && !levels.length) throw new AppError(400, "Choose at least one class level before opening applications.");
    return kit.withPermission(user, schoolId, "admissions.manage", async (tx, roles, access) => {
      access.needWide("admissions.manage"); // one form for the whole school
      const before = await one(tx, sql`SELECT is_open AS open, intro, levels, number_prefix AS "numberPrefix" FROM gradepath.admission_forms WHERE school_id = ${schoolId} FOR UPDATE`);
      await tx.execute(sql`INSERT INTO gradepath.admission_forms(school_id, is_open, intro, levels, number_prefix, updated_by, updated_at)
        VALUES (${schoolId}, ${input.isOpen === true}, ${clean(input.intro, 1500)}, ${textArray(levels)}, ${prefix}, ${user.id}, ${now()})
        ON CONFLICT (school_id) DO UPDATE SET is_open = excluded.is_open, intro = excluded.intro, levels = excluded.levels,
          number_prefix = excluded.number_prefix, updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
      await kit.audit(tx, schoolId, user, "admissions.form", schoolId, { isOpen: input.isOpen === true, ...changes(before, { open: input.isOpen === true, intro: clean(input.intro, 1500), levels, numberPrefix: prefix }) });
      return { isOpen: input.isOpen === true, levels, numberPrefix: prefix };
    });
  }

  const list = (user, schoolId, query = {}) => kit.withPermission(user, schoolId, "admissions.manage", async tx => {
    const { limit, offset } = page(query);
    const wanted = clean(query.status, 20);
    const search = "%" + clean(query.q, 60).toLowerCase().replace(/[%_\\]/g, "") + "%";
    const match = sql`(${wanted} = '' OR status = ${wanted}) AND (lower(full_name) LIKE ${search} OR lower(reference) LIKE ${search})`;
    const found = await rows(tx, sql`SELECT ${COLUMNS} FROM gradepath.applications WHERE ${match} ORDER BY created_at DESC, id LIMIT ${limit} OFFSET ${offset}`);
    const { total } = await one(tx, sql`SELECT count(*)::int AS total FROM gradepath.applications WHERE ${match}`);
    const counts = await rows(tx, sql`SELECT status, count(*)::int AS n FROM gradepath.applications GROUP BY status`);
    const files = await kit.filesFor(tx, "application", found.map(a => a.id));
    return { applications: found.map(a => ({ ...view(a), documents: files.filter(f => f.owner === a.id) })), total, counts: Object.fromEntries(counts.map(c => [c.status, c.n])) };
  });

  async function decide(user, schoolId, id, input = {}) {
    const next = input.status, note = clean(input.note, 500);
    const from = {
      reviewing: ["submitted"], approved: ["submitted", "reviewing"], rejected: ["submitted", "reviewing", "approved"], withdrawn: ["submitted", "reviewing", "approved"]
    }[next];
    if (!from) throw new AppError(400, "Choose reviewing, approve, reject or withdrawn.");
    if (next === "rejected" && note.length < 3) throw new AppError(400, "Give a short reason. The applicant will see it.");
    return kit.withPermission(user, schoolId, "admissions.manage", async tx => {
      const row = await one(tx, sql`UPDATE gradepath.applications SET status = ${next}, decision_note = ${note}, reviewed_by = ${user.id}, reviewed_at = ${now()}, updated_at = ${now()}
        WHERE id = ${String(id)} AND status IN (${inList(from)}) RETURNING ${COLUMNS}`);
      if (!row) throw new AppError(409, "That application has already moved on. Refresh the list.");
      await kit.audit(tx, schoolId, user, "application." + next, row.id, { reference: row.reference });
      return { application: view(row) };
    });
  }

  async function verifyDocument(user, schoolId, fileId, input = {}) {
    if (!["accepted", "refused"].includes(input.verified)) throw new AppError(400, "Choose accept or refuse.");
    return kit.withPermission(user, schoolId, "admissions.manage", async tx => {
      const row = await one(tx, sql`UPDATE gradepath.school_files SET verified = ${input.verified}, verified_by = ${user.id}, verified_at = ${now()}
        WHERE id = ${String(fileId)} AND application_id IS NOT NULL RETURNING id, verified`);
      if (!row) throw new AppError(404, "Document not found.");
      await kit.audit(tx, schoolId, user, "document." + input.verified, row.id);
      return row;
    });
  }

  async function newAdmissionNumber(tx, schoolId) {
    const prefix = (await one(tx, sql`SELECT number_prefix FROM gradepath.admission_forms WHERE school_id = ${schoolId}`))?.number_prefix || "";
    const year = lagosDay(now()).slice(0, 4) + "/";
    for (let tries = 0; tries < 500; tries++) {
      const candidate = prefix + year + String(await kit.nextNumber(tx, schoolId, "admission")).padStart(3, "0");
      if (!await one(tx, sql`SELECT 1 AS used FROM gradepath.students WHERE admission_no = ${candidate} AND school_id = ${schoolId}`)) return candidate;
    }
    throw new AppError(409, "Enter an admission number for this student.");
  }

  /* Approved application to student: number, record, class, guardian. All or nothing. */
  async function register(user, schoolId, id, input = {}) {
    return kit.withPermission(user, schoolId, "admissions.manage", async tx => {
      const app = await one(tx, sql`SELECT ${COLUMNS} FROM gradepath.applications WHERE id = ${String(id)} FOR UPDATE`);
      if (!app) throw new AppError(404, "Application not found.");
      if (app.status !== "approved") throw new AppError(409, "Approve the application first.");
      await kit.limits?.check(tx, schoolId, "students", 1);
      const term = await kit.currentTerm(tx);
      const classId = clean(input.classId, 64) || null;
      if (classId && !term) throw new AppError(400, "Set the current term before putting students in classes.");
      const admissionNo = normalAdmission(input.admissionNo) || await newAdmissionNumber(tx, schoolId);
      if (!/^[A-Z0-9/-]{2,20}$/.test(admissionNo)) throw new AppError(400, "Admission numbers use 2–20 letters, digits, / or -.");
      const studentId = newId();
      const campusId = (classId && (await one(tx, sql`SELECT campus_id FROM gradepath.classes WHERE id = ${classId} AND school_id = ${schoolId}`))?.campus_id) || (await one(tx, sql`SELECT campus_id FROM gradepath.applications WHERE id = ${app.id}`)).campus_id;
      await guarded(async () => {
        await tx.execute(sql`INSERT INTO gradepath.students(id, school_id, admission_no, full_name, gender, date_of_birth, campus_id, created_at, updated_at)
          VALUES (${studentId}, ${schoolId}, ${admissionNo}, ${app.full_name}, ${app.gender}, ${app.dob}, ${campusId}, ${now()}, ${now()})`);
        if (classId) await tx.execute(sql`INSERT INTO gradepath.enrolments(school_id, student_id, session_id, class_id, created_at, updated_at)
          VALUES (${schoolId}, ${studentId}, ${term.session_id}, ${classId}, ${now()}, ${now()})`);
        await tx.execute(sql`INSERT INTO gradepath.student_movements(id, school_id, student_id, kind, to_class_id, session_id, note, actor_id, at)
          VALUES (${newId()}, ${schoolId}, ${studentId}, 'admitted', ${classId}, ${classId ? term.session_id : null}, ${"Application " + app.reference}, ${user.id}, ${now()})`);
        await tx.execute(sql`UPDATE gradepath.applications SET status = 'registered', student_id = ${studentId}, updated_at = ${now()} WHERE id = ${app.id}`);
      }, { duplicate: "That admission number is already used.", missing: "Choose a class of this school." });
      const guardian = await guardians.linkFromApplication(tx, schoolId, user.id,
        { fullName: app.guardian_name, email: app.guardian_email, phone: app.guardian_phone, relationship: app.relationship, studentId });
      await kit.audit(tx, schoolId, user, "application.register", app.id, { admissionNo });
      return { student: { id: studentId, admissionNo, fullName: app.full_name, classId }, guardian };
    });
  }

  const addMovement = (tx, schoolId, user, m) => tx.execute(sql`INSERT INTO gradepath.student_movements(id, school_id, student_id, kind, from_class_id, to_class_id, from_campus_id, to_campus_id, session_id, note, actor_id, at)
    VALUES (${newId()}, ${schoolId}, ${m.studentId}, ${m.kind}, ${m.from ?? null}, ${m.to ?? null}, ${m.fromCampus ?? null}, ${m.toCampus ?? null}, ${m.sessionId}, ${m.note ?? ""}, ${user.id}, ${now()})`);

  /* End of session: move chosen students of one class into next session's class, repeat them, or graduate them. */
  async function promote(user, schoolId, input = {}) {
    const outcome = input.outcome;
    if (!["promoted", "repeated", "graduated"].includes(outcome)) throw new AppError(400, "Choose promote, repeat or graduate.");
    const ids = [...new Set((Array.isArray(input.studentIds) ? input.studentIds : []).map(String))];
    if (!ids.length || ids.length > 500) throw new AppError(400, "Choose 1 to 500 students.");
    const fromSession = clean(input.fromSessionId, 64), fromClass = clean(input.fromClassId, 64);
    const toSession = clean(input.toSessionId, 64), toClass = clean(input.toClassId, 64);
    if (outcome !== "graduated" && (!toSession || !toClass || toSession === fromSession)) throw new AppError(400, "Choose the next session and class.");
    return kit.withPermission(user, schoolId, "students.move", tx => guarded(async () => {
      const found = await rows(tx, sql`SELECT e.student_id FROM gradepath.enrolments e JOIN gradepath.students s ON s.id = e.student_id
        WHERE e.session_id = ${fromSession} AND e.class_id = ${fromClass} AND s.status = 'active' AND e.student_id IN (${inList(ids)})`);
      if (found.length !== ids.length) throw new AppError(400, "Some of those students aren't active members of that class. Refresh and try again.");
      const leaving = outcome === "graduated";
      for (const studentId of ids) {
        if (leaving) await tx.execute(sql`UPDATE gradepath.students SET status = 'graduated', updated_at = ${now()} WHERE id = ${studentId}`);
        else await tx.execute(sql`INSERT INTO gradepath.enrolments(school_id, student_id, session_id, class_id, created_at, updated_at)
          VALUES (${schoolId}, ${studentId}, ${toSession}, ${toClass}, ${now()}, ${now()})`);
        await addMovement(tx, schoolId, user, { studentId, kind: outcome, from: fromClass, to: leaving ? null : toClass, sessionId: leaving ? fromSession : toSession });
      }
      await kit.audit(tx, schoolId, user, "students." + outcome, fromClass, { count: ids.length });
      return { moved: ids.length, outcome };
    }, { duplicate: "Some of these students already have a class in that session.", missing: "Choose a session and class of this school." }));
  }

  /* One student: change class this session, transfer out, or return. */
  async function move(user, schoolId, studentId, input = {}) {
    const kind = input.kind, note = clean(input.note, 300);
    if (!["class_change", "transfer_out", "returned"].includes(kind)) throw new AppError(400, "Choose class change, transfer out or return.");
    if (kind === "transfer_out" && note.length < 3) throw new AppError(400, "Say where the student is going or why they are leaving.");
    return kit.withPermission(user, schoolId, "students.move", tx => guarded(async () => {
      const student = await one(tx, sql`SELECT id, status FROM gradepath.students WHERE id = ${String(studentId)} AND school_id = ${schoolId} FOR UPDATE`);
      if (!student) throw new AppError(404, "Student not found.");
      if (student.status !== (kind === "returned" ? "left" : "active")) throw new AppError(409, "The student's current status doesn't allow that.");
      const term = await kit.needTerm(tx);
      const place = await one(tx, sql`SELECT class_id FROM gradepath.enrolments WHERE student_id = ${student.id} AND session_id = ${term.session_id}`);
      const toClass = kind === "transfer_out" ? null : clean(input.classId, 64) || null;
      if (kind === "class_change" && (!toClass || toClass === place?.class_id)) throw new AppError(400, "Choose a different class.");
      if (kind === "returned") await kit.limits?.check(tx, schoolId, "students", 1);
      if (toClass) await tx.execute(sql`INSERT INTO gradepath.enrolments(school_id, student_id, session_id, class_id, created_at, updated_at)
        VALUES (${schoolId}, ${student.id}, ${term.session_id}, ${toClass}, ${now()}, ${now()})
        ON CONFLICT (student_id, session_id) DO UPDATE SET class_id = excluded.class_id, updated_at = excluded.updated_at`);
      const status = kind === "transfer_out" ? "left" : "active";
      if (kind !== "class_change") await tx.execute(sql`UPDATE gradepath.students SET status = ${status}, updated_at = ${now()} WHERE id = ${student.id}`);
      await addMovement(tx, schoolId, user, { studentId: student.id, kind, from: place?.class_id, to: toClass, sessionId: term.session_id, note });
      await kit.audit(tx, schoolId, user, "student." + kind, student.id);
      return { studentId: student.id, kind, status };
    }, { missing: "Choose a class of this school." }));
  }

  /* Moves a student to another campus of the same school, into a class there. Their history, results and past bills stay. */
  async function transfer(user, schoolId, studentId, input = {}) {
    const campusId = clean(input.campusId, 64), classId = clean(input.classId, 64) || null, note = clean(input.note, 300);
    if (!campusId) throw new AppError(400, "Choose the campus they are moving to.");
    return kit.withPermission(user, schoolId, "students.move", (tx, roles, access) => guarded(async () => {
      const student = await one(tx, sql`SELECT id, status, campus_id FROM gradepath.students WHERE id = ${String(studentId)} AND school_id = ${schoolId} FOR UPDATE`);
      if (!student) throw new AppError(404, "Student not found.");
      access.needAt("students.move", student.campus_id); access.needAt("students.move", campusId);
      if (student.status !== "active") throw new AppError(409, "Only an active student can change campus.");
      if (student.campus_id === campusId) throw new AppError(400, "They are already at that campus.");
      if (!await one(tx, sql`SELECT 1 AS ok FROM gradepath.campuses WHERE id = ${campusId} AND status = 'active'`)) throw new AppError(400, "Choose an open campus of this school.");
      if (classId && !await one(tx, sql`SELECT 1 AS ok FROM gradepath.classes WHERE id = ${classId} AND campus_id = ${campusId} AND status = 'active'`)) throw new AppError(400, "Choose a class at the new campus.");
      const term = await kit.currentTerm(tx);
      if (classId && !term) throw new AppError(400, "Set the current term before putting students in classes.");
      const old = term && await one(tx, sql`DELETE FROM gradepath.enrolments WHERE student_id = ${student.id} AND session_id = ${term.session_id} RETURNING class_id`);
      await tx.execute(sql`UPDATE gradepath.students SET campus_id = ${campusId}, updated_at = ${now()} WHERE id = ${student.id}`);
      if (classId) await tx.execute(sql`INSERT INTO gradepath.enrolments(school_id, student_id, session_id, class_id, created_at, updated_at) VALUES (${schoolId}, ${student.id}, ${term.session_id}, ${classId}, ${now()}, ${now()})`);
      await addMovement(tx, schoolId, user, { studentId: student.id, kind: "campus_transfer", from: old?.class_id, to: classId, fromCampus: student.campus_id, toCampus: campusId, sessionId: term?.session_id ?? null, note });
      await kit.audit(tx, schoolId, user, "student.campus_transfer", student.id, { from: student.campus_id, to: campusId });
      return { studentId: student.id, campusId, classId };
    }));
  }

  const profile = (user, schoolId, studentId) => kit.withPermission(user, schoolId, "students.view", async tx => {
    const s = await one(tx, sql`SELECT id, admission_no, full_name, gender, date_of_birth::text AS dob, status, user_id FROM gradepath.students
      WHERE id = ${String(studentId)} AND school_id = ${schoolId}`);
    if (!s) throw new AppError(404, "Student not found.");
    const places = await rows(tx, sql`SELECT c.name AS class_name, a.name AS session_name FROM gradepath.enrolments e JOIN gradepath.classes c ON c.id = e.class_id
      JOIN gradepath.academic_sessions a ON a.id = e.session_id WHERE e.student_id = ${s.id} ORDER BY a.name DESC`);
    const moves = await rows(tx, sql`SELECT m.kind, m.note, m.at, f.name AS from_name, t.name AS to_name FROM gradepath.student_movements m
      LEFT JOIN gradepath.classes f ON f.id = m.from_class_id LEFT JOIN gradepath.classes t ON t.id = m.to_class_id WHERE m.student_id = ${s.id} ORDER BY m.at DESC LIMIT 50`);
    const adults = await rows(tx, sql`SELECT g.full_name, g.email, g.phone, l.relationship, l.status FROM gradepath.guardian_links l
      JOIN gradepath.guardians g ON g.id = l.guardian_id WHERE l.student_id = ${s.id} ORDER BY g.full_name`);
    const attendance = await one(tx, sql`SELECT count(*)::int AS days, count(*) FILTER (WHERE m.status IN ('present', 'late'))::int AS present FROM gradepath.attendance_marks m
      JOIN gradepath.attendance_registers r ON r.id = m.register_id JOIN gradepath.terms t ON t.id = r.term_id AND t.is_current WHERE m.student_id = ${s.id}`);
    return {
      student: { id: s.id, admissionNo: s.admission_no, fullName: s.full_name, gender: s.gender, dateOfBirth: s.dob, status: s.status, campusId: s.campus_id, hasAccount: Boolean(s.user_id) },
      classes: places.map(p => ({ className: p.class_name, session: p.session_name })), attendance,
      guardians: adults.map(g => ({ fullName: g.full_name, email: g.email, phone: g.phone, relationship: g.relationship, status: g.status })),
      history: moves.map(m => ({ kind: m.kind, note: m.note, at: num(m.at), from: m.from_name || "", to: m.to_name || "" }))
    };
  });

  const document = (user, schoolId, fileId) => kit.withPermission(user, schoolId, "admissions.manage", tx => kit.fileContent(tx, fileId));

  return { publicForm, apply, status, upload, getForm, saveForm, list, decide, verifyDocument, register, promote, move, transfer, profile, document };
}
