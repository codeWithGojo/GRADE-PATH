// Import and export for a school's lists. docs/IMPORT_EXPORT.md.
//   * Every import is checked first and shown row by row. Nothing is saved while any row has a problem, and what is saved must be exactly what
//     was shown: the check returns a mark, and saving works the plan out again and refuses if the mark differs.
//   * An import can do no more than the person could do one record at a time. Row security applies underneath, as everywhere.
//   * A blank cell never wipes what is already there, and nothing is deleted.
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { STAFF, rows, one, num, text, hash, EMAIL, guarded, day, lagosDay, textArray, needAuthority } from "./school-kit.mjs";
import { INVITE_LIFETIME, normalAdmission, studentInput } from "./school-core.mjs";

const MOST = { students: 2000, staff: 500 }, PAGE = 5000;
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const low = value => text(value, 120).toLowerCase();

/* 2011-03-25, 25/3/2011, 25-03-2011, 25.3.2011 or 25 March 2011: the day comes first, as in Nigeria. */
export function anyDay(value, name) {
  const plain = text(value, 30), two = n => String(n).padStart(2, "0"); let m;
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(plain))) return day(m[3] + "-" + two(m[2]) + "-" + two(m[1]), { name });
  if ((m = /^(\d{1,2})[ -]([a-z]{3,9})\.?[ ,-]+(\d{4})$/i.exec(plain)) && MONTHS.includes(m[2].slice(0, 3).toLowerCase())) return day(m[3] + "-" + two(MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1) + "-" + two(m[1]), { name });
  return day(plain, { name });
}

export function createBulk(kit) {
  const { tenancy, now, newId, atCampus } = kit;

  /* ---------- what both imports share ---------- */

  function list(input, kind) {
    const all = Array.isArray(input.rows) ? input.rows : [];
    if (!all.length) throw new AppError(400, "There are no rows to import.");
    if (all.length > MOST[kind]) throw new AppError(400, "Import at most " + MOST[kind].toLocaleString("en-GB") + " " + kind + " at a time. Split the list into smaller files.");
    return all.map((r, i) => ({ ...(r && typeof r === "object" ? r : {}), line: Number.isInteger(r?.line) && r.line > 0 && r.line < 10_000_000 ? r.line : i + 1 }));
  }
  /* Runs a row's own checks. What a person can fix is reported beside the row; anything else stops the import. */
  const attempt = async (row, work) => { try { await work(); } catch (error) { if (!(error instanceof AppError)) throw error; row.action = "problem"; row.note = error.message[0].toUpperCase() + error.message.slice(1); } };
  const problem = message => { throw new AppError(400, message); };
  const shown = ({ line, key, name, action, note = "", changes = [] }) => ({ line, key, name, action, note, changes });
  const report = (plan, mark) => ({ mark, counts: Object.fromEntries(["add", "change", "same", "skip", "problem"].map(a => [a, plan.filter(r => r.action === a).length])), rows: plan.map(shown) });
  function agreed(input, plan, mark) {
    const { counts } = report(plan, mark);
    if (counts.problem) throw new AppError(409, "Some rows have a problem now. Check the list again. Nothing was saved.");
    if (input.mark !== mark) throw new AppError(409, "The school's records changed after you checked this list. Check it again. Nothing was saved.");
    if (!counts.add && !counts.change) throw new AppError(400, "There is nothing to save: every row is already here.");
    return counts;
  }
  /* Only the cells that say something different. pairs: [field, name shown, what is there, what the file says]. */
  const differences = pairs => pairs.filter(([, , from, to]) => to !== "" && to !== null && to !== undefined && (from ?? "") !== to);

  /* ---------- students ---------- */

  /* rows: [{ line, admissionNo, fullName, className, gender, dateOfBirth, campus }]. update: also change students who are already here. */
  async function students(user, schoolId, input = {}) {
    const wanted = list(input, "students"), update = input.update === true, saving = typeof input.mark === "string" && input.mark !== "";
    return tenancy.may(user.id, schoolId, ["students.create", "students.edit"], (tx, _roles, access) => guarded(async () => {
      const term = await kit.currentTerm(tx), today = lagosDay(now()), sees = campus => access.covers("students.view", campus);
      const campuses = await rows(tx, sql`SELECT id, name, is_default FROM gradepath.campuses WHERE school_id = ${schoolId} AND status = 'active'`), campusName = id => campuses.find(c => c.id === id)?.name ?? "";
      const classes = await rows(tx, sql`SELECT id, name, campus_id FROM gradepath.classes WHERE school_id = ${schoolId} AND status = 'active'`), className = id => classes.find(c => c.id === id)?.name ?? "";
      const chosen = clean(input.campusId, 64); if (chosen && !campuses.some(c => c.id === chosen)) problem("Choose an open campus of this school.");
      const numbers = [...new Set(wanted.map(r => normalAdmission(r.admissionNo)).filter(Boolean))], names = [...new Set(wanted.map(r => low(r.fullName)).filter(Boolean))];
      const here = new Map((await rows(tx, sql`SELECT s.id, s.admission_no, s.full_name, s.gender, s.date_of_birth::text AS born, s.status, s.campus_id, s.updated_at, e.class_id FROM gradepath.students s
        LEFT JOIN gradepath.enrolments e ON e.student_id = s.id AND e.session_id = ${term?.session_id ?? ""} WHERE s.school_id = ${schoolId} AND s.admission_no = ANY (${textArray(numbers)})`)).map(s => [s.admission_no, s]));
      const alike = await rows(tx, sql`SELECT s.admission_no, lower(s.full_name) AS name, s.date_of_birth::text AS born, s.campus_id FROM gradepath.students s WHERE s.school_id = ${schoolId} AND s.status = 'active' AND lower(s.full_name) = ANY (${textArray(names)})`);
      const seen = new Map(), people = new Map(), plan = [];

      for (const r of wanted) {
        const row = { line: r.line, key: normalAdmission(r.admissionNo), name: text(r.fullName, 80), action: "problem", note: "", changes: [] }; plan.push(row);
        await attempt(row, () => {
          if (!row.key) problem("No admission number.");
          if (text(r.fullName, 200).length > 80) problem("That name is longer than 80 characters.");
          if (seen.has(row.key)) problem("Admission number " + row.key + " is also on row " + seen.get(row.key) + ".");
          seen.set(row.key, r.line);
          const born = r.dateOfBirth ? anyDay(r.dateOfBirth, "date of birth") : null; if (born && (born > today || born < "1900-01-01")) problem("The date of birth can't be right: " + born + ".");
          const place = text(r.campus, 80), campus = place ? campuses.find(c => c.name.toLowerCase() === place.toLowerCase()) : null; if (place && !campus) problem("There is no open campus called " + place + ".");
          const old = here.get(row.key);
          if (old) {
            if (!row.name && sees(old.campus_id)) row.name = old.full_name;
            if (!update) { row.action = "skip"; row.note = "Already here, so left as it is."; return; }
            if (!access.covers("students.edit", old.campus_id)) problem("Already here, and your role can't change this student.");
            if (campus && campus.id !== old.campus_id) problem("This student is at " + campusName(old.campus_id) + ". Use Student profiles to move them to another campus.");
            const next = studentInput({ admissionNo: row.key, fullName: r.fullName || old.full_name, gender: r.gender || old.gender, dateOfBirth: born || old.born });
            const klass = r.className ? inClass(r.className, old.campus_id) : null;
            const found = differences([["fullName", "Name", old.full_name, next.fullName], ["gender", "Gender", old.gender, next.gender], ["dateOfBirth", "Date of birth", old.born, next.dateOfBirth], ["classId", "Class", old.class_id, klass]]);
            if (found.length && old.status !== "active") problem("This student is marked as " + old.status + ". Bring them back on Student profiles first.");
            if (found.some(([f]) => f === "classId") && !access.covers("students.move", old.campus_id)) problem("Your role can't move students to another class.");
            row.changes = found.map(([f, label, from, to]) => f === "classId" ? { field: label, from: className(from), to: className(to) } : { field: label, from: from ?? "", to });
            row.action = found.length ? "change" : "same"; row.save = { id: old.id, was: num(old.updated_at), ...next, classId: found.some(([f]) => f === "classId") ? klass : null, fromClass: old.class_id };
            return;
          }
          if (!access.can("students.create")) problem("Not in this school yet, and your role can't add students.");
          const next = studentInput({ ...r, admissionNo: row.key, dateOfBirth: born }), at = campus?.id || chosen;
          const klass = r.className ? inClass(r.className, at, access.campuses("students.create")) : null, home = klass ? classes.find(c => c.id === klass).campus_id : access.campusFor("students.create", at) || campuses.find(c => c.is_default)?.id;
          if (!access.covers("students.create", home)) problem("Your role can't add students at that campus.");
          const who = row.name.toLowerCase(), same = (a, b) => !a || !b || a === b, twin = (people.get(who) ?? []).find(p => same(p.born, born)), known = alike.find(s => s.name === who && same(s.born, born) && sees(s.campus_id));
          people.set(who, [...(people.get(who) ?? []), { line: r.line, born }]);
          row.note = twin ? "Same name as row " + twin.line + ". Is this the same person twice?" : known ? "Same name as " + known.admission_no + ", who is already here. Is this the same person?" : "";
          row.action = "add"; row.save = { id: newId(), campusId: home, ...next, classId: klass };
          row.changes = [["Class", className(klass)], ["Gender", next.gender], ["Date of birth", next.dateOfBirth], ["Campus", campuses.length > 1 ? campusName(home) : ""]].filter(([, to]) => to).map(([field, to]) => ({ field, from: "", to }));
        });
      }
      function inClass(name, campus, mine = null) {
        const same = classes.filter(c => c.name.toLowerCase() === low(name) && (!campus || c.campus_id === campus) && (mine === null || mine.includes(c.campus_id)));
        if (!same.length) problem("There is no class called " + text(name, 40) + (campus && campuses.length > 1 ? " at " + campusName(campus) : "") + ".");
        if (same.length > 1) problem("More than one campus has a class called " + same[0].name + ". Say which campus.");
        if (!term) problem("Set the current term before putting students in classes.");
        return same[0].id;
      }

      const adding = plan.filter(r => r.action === "add"), changing = plan.filter(r => r.action === "change");
      const mark = hash(JSON.stringify([schoolId, term?.id ?? "", update, plan.map(shown), changing.map(r => r.save), adding.map(r => [r.save.campusId, r.save.classId])]));
      if (!saving) return report(plan, mark);
      const counts = agreed(input, plan, mark), at = now(), json = value => sql`${JSON.stringify(value)}::jsonb`;
      if (adding.length) {
        await kit.limits?.check(tx, schoolId, "students", adding.length);
        await tx.execute(sql`INSERT INTO gradepath.students(id, school_id, campus_id, admission_no, full_name, gender, date_of_birth, created_at, updated_at)
          SELECT x.id, ${schoolId}, x."campusId", x."admissionNo", x."fullName", x.gender, x."dateOfBirth", ${at}, ${at} FROM jsonb_to_recordset(${json(adding.map(r => r.save))}) AS x(id text, "campusId" text, "admissionNo" text, "fullName" text, gender text, "dateOfBirth" date)`);
      }
      if (changing.length) {
        const done = await rows(tx, sql`UPDATE gradepath.students s SET full_name = x."fullName", gender = x.gender, date_of_birth = x."dateOfBirth", updated_at = greatest(${at}, s.updated_at + 1)
          FROM jsonb_to_recordset(${json(changing.map(r => r.save))}) AS x(id text, was bigint, "fullName" text, gender text, "dateOfBirth" date) WHERE s.id = x.id AND s.school_id = ${schoolId} AND s.updated_at = x.was RETURNING s.id`);
        if (done.length !== changing.length) throw new AppError(409, "Someone else changed one of these students just now. Check the list again. Nothing was saved.");
      }
      const placed = [...adding, ...changing].filter(r => r.save.classId).map(r => r.save), moved = changing.filter(r => r.save.classId).map(r => ({ move: newId(), id: r.save.id, from: r.save.fromClass, to: r.save.classId }));
      if (placed.length) await tx.execute(sql`INSERT INTO gradepath.enrolments(school_id, student_id, session_id, class_id, created_at, updated_at)
        SELECT ${schoolId}, x.id, ${term.session_id}, x."classId", ${at}, ${at} FROM jsonb_to_recordset(${json(placed)}) AS x(id text, "classId" text) ON CONFLICT (student_id, session_id) DO UPDATE SET class_id = excluded.class_id, updated_at = excluded.updated_at`);
      if (moved.length) await tx.execute(sql`INSERT INTO gradepath.student_movements(id, school_id, student_id, kind, from_class_id, to_class_id, session_id, note, actor_id, at)
        SELECT x.move, ${schoolId}, x.id, 'class_change', x."from", x."to", ${term.session_id}, 'From an imported list', ${user.id}, ${at} FROM jsonb_to_recordset(${json(moved)}) AS x(move text, id text, "from" text, "to" text)`);
      await kit.audit(tx, schoolId, user, "student.import", "", { added: adding.length, changed: changing.length, moved: moved.length });
      return { saved: true, counts };
    }, { duplicate: "One of these admission numbers is already used at a campus you can't see. Ask the school office. Nothing was saved." }));
  }

  /* ---------- staff ---------- */

  const FIELDS = [["full_name", "fullName", "Name", 80], ["staff_no", "staffNo", "Staff number", 20], ["job_title", "jobTitle", "Job title", 60], ["phone", "phone", "Phone", 20], ["qualification", "qualification", "Qualification", 120], ["started_on", "startedOn", "Start date", 30]];

  /* rows: [{ line, email, fullName, staffNo, jobTitle, phone, qualification, startedOn, role, campus, department }]. People who aren't here yet are
     invited, and their record is filled in when they join. update: also change the records of people already here. renew: new codes for open invites. */
  async function staff(user, schoolId, input = {}) {
    const wanted = list(input, "staff"), update = input.update === true, renew = input.renew === true, saving = typeof input.mark === "string" && input.mark !== "";
    return tenancy.may(user.id, schoolId, "staff.manage", (tx, base, access) => guarded(async () => {
      const campuses = await rows(tx, sql`SELECT id, name FROM gradepath.campuses WHERE school_id = ${schoolId} AND status = 'active'`), departments = await rows(tx, sql`SELECT id, name FROM gradepath.departments WHERE school_id = ${schoolId} AND status = 'active'`);
      const roles = await rows(tx, sql`SELECT id, name FROM gradepath.roles WHERE status = 'active' AND id <> 'owner' ORDER BY (school_id IS NOT NULL), position`), chosen = clean(input.campusId, 64);
      if (chosen && !campuses.some(c => c.id === chosen)) problem("Choose an open campus of this school.");
      const emails = [...new Set(wanted.map(r => low(r.email)).filter(Boolean))];
      const here = new Map((await rows(tx, sql`SELECT u.id, lower(u.email) AS email, p.full_name, p.staff_no, p.job_title, p.phone, p.qualification, p.started_on::text AS started_on, p.employment_status, p.campus_id, p.department_id, p.updated_at
        FROM gradepath.users u LEFT JOIN gradepath.staff_profiles p ON p.user_id = u.id AND p.school_id = ${schoolId} WHERE lower(u.email) = ANY (${textArray(emails)})
          AND EXISTS (SELECT 1 FROM gradepath.school_memberships m WHERE m.school_id = ${schoolId} AND m.user_id = u.id AND m.status IN ('active', 'suspended') AND m.role IN ('owner', 'admin', 'teacher'))`)).map(p => [p.email, p]));
      const open = new Map((await rows(tx, sql`SELECT id, email, role FROM gradepath.school_invites WHERE school_id = ${schoolId} AND email = ANY (${textArray(emails)}) AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ${now()} ORDER BY created_at`)).map(i => [i.email, i]));
      const taken = new Map((await rows(tx, sql`SELECT user_id, staff_no FROM gradepath.staff_profiles WHERE school_id = ${schoolId} AND staff_no <> ''`)).map(p => [p.staff_no, p.user_id]));
      const seen = new Map(), used = new Map(), grants = new Map(), plan = [];
      const named = (all, value, what) => { const v = low(value); if (!v) return null; const f = all.find(x => x.name.toLowerCase() === v); return f || problem("There is no " + what + " called " + text(value, 60) + "."); };
      const mayGive = async (role, campus, department) => { const key = [role, campus, department].join("|"); if (!grants.has(key)) grants.set(key, (await one(tx, sql`SELECT gradepath.may_grant(${role}, ${campus}, ${department}) AS ok`)).ok); return grants.get(key); };

      for (const r of wanted) {
        const row = { line: r.line, key: low(r.email), name: text(r.fullName, 80), action: "problem", note: "", changes: [] }; plan.push(row);
        await attempt(row, async () => {
          if (!EMAIL.test(row.key)) problem(row.key ? "That email address isn't right." : "No email address.");
          if (seen.has(row.key)) problem("This email is also on row " + seen.get(row.key) + ".");
          seen.set(row.key, r.line);
          const file = Object.fromEntries(FIELDS.map(([column, key, label, most]) => { const v = text(r[key], 200); if (v.length > most) problem(label + " is too long: use up to " + most + " characters."); return [column, v]; }));
          file.staff_no = file.staff_no.toUpperCase(); file.started_on = file.started_on ? anyDay(file.started_on, "start date") : "";
          if (!/^[0-9+ ]{0,20}$/.test(file.phone)) problem("Phone numbers use digits, spaces and +.");
          const old = here.get(row.key), holder = file.staff_no && taken.get(file.staff_no);
          const numbered = () => { if (!file.staff_no) return; if (holder && holder !== old?.id) problem("Staff number " + file.staff_no + " belongs to someone else."); if (used.has(file.staff_no)) problem("Staff number " + file.staff_no + " is also on row " + used.get(file.staff_no) + "."); used.set(file.staff_no, r.line); };
          if (old) {
            if (!row.name) row.name = old.full_name || "";
            if (!update) { row.action = "skip"; row.note = "Already works here, so left as it is."; return; }
            numbered();
            await needAuthority(tx, schoolId, user, base, access, old.id);
            if (!access.covers("staff.manage", old.campus_id, old.department_id)) problem("You can only change staff at your own campus.");
            const found = differences(FIELDS.map(([column, , label]) => [column, label, old[column], file[column]]));
            row.changes = found.map(([, label, from, to]) => ({ field: label, from: from ?? "", to })); row.action = found.length ? "change" : "same";
            if ((r.role || r.campus || r.department) && found.length) row.note = "Role, campus and department aren't changed by a list. Use the Staff page.";
            row.save = { id: old.id, was: num(old.updated_at), values: Object.fromEntries(FIELDS.map(([c]) => [c, file[c] || old[c] || ""])) };
            return;
          }
          const campus = named(campuses, r.campus, "open campus")?.id ?? (chosen || null), department = named(departments, r.department, "department")?.id ?? null, role = named(roles, r.role, "role") ?? roles.find(x => x.id === "teacher");
          const invited = open.get(row.key);
          if (invited && (!renew || invited.role === "admin")) { row.action = "skip"; row.note = invited.role === "admin" ? "Already invited as an administrator." : "Already invited, and hasn't joined yet."; return; }
          numbered();
          if (!access.covers("staff.manage", campus, department)) problem("You can only invite people to your own campus. Say which campus.");
          if (!await mayGive(role.id, campus, department)) problem("You can't give the role " + role.name + (campus ? " there" : " for the whole school") + ".");
          row.action = "add"; row.note = invited ? "Gets a new code. The old one stops working." : "";
          row.save = { roleId: role.id, campusId: campus, departmentId: department, replaces: invited?.id ?? null, details: Object.fromEntries(Object.entries(file).filter(([, v]) => v)) };
          row.changes = [["Role", role.name], ["Campus", campuses.length > 1 ? campuses.find(c => c.id === campus)?.name ?? "Whole school" : ""], ["Department", departments.find(d => d.id === department)?.name], ...FIELDS.slice(1).map(([c, , label]) => [label, file[c]])].filter(([, to]) => to).map(([field, to]) => ({ field, from: "", to }));
        });
      }

      const adding = plan.filter(r => r.action === "add"), changing = plan.filter(r => r.action === "change"), mark = hash(JSON.stringify([schoolId, update, renew, plan.map(r => [shown(r), r.save ?? null])]));
      if (!saving) return report(plan, mark);
      const counts = agreed(input, plan, mark), at = now(), json = value => sql`${JSON.stringify(value)}::jsonb`, replaced = adding.map(r => r.save.replaces).filter(Boolean);
      if (replaced.length && (await rows(tx, sql`UPDATE gradepath.school_invites SET revoked_at = ${at} WHERE school_id = ${schoolId} AND id = ANY (${textArray(replaced)}) AND accepted_at IS NULL AND revoked_at IS NULL RETURNING id`)).length !== replaced.length) throw new AppError(409, "One of these invites was used or cancelled just now. Check the list again. Nothing was saved.");
      const invites = adding.map(r => ({ ...r.save, id: newId(), email: r.key, code: randomBytes(24).toString("base64url"), name: r.name }));
      if (invites.length) {
        await kit.limits?.check(tx, schoolId, "staff", invites.length);
        await tx.execute(sql`INSERT INTO gradepath.school_invites(id, school_id, email, role, role_id, campus_id, department_id, token_hash, expires_at, created_by, created_at, details)
          SELECT x.id, ${schoolId}, x.email, 'teacher', x."roleId", x."campusId", x."departmentId", x.digest, ${at + INVITE_LIFETIME}, ${user.id}, ${at}, x.details
          FROM jsonb_to_recordset(${json(invites.map(({ code, name, replaces, ...i }) => ({ ...i, digest: hash(code) })))}) AS x(id text, email text, "roleId" text, "campusId" text, "departmentId" text, digest text, details jsonb)`);
      }
      for (const { save } of changing) {
        const v = save.values, done = await rows(tx, sql`INSERT INTO gradepath.staff_profiles AS p (school_id, user_id, full_name, staff_no, job_title, phone, qualification, started_on, created_at, updated_at)
          VALUES (${schoolId}, ${save.id}, ${v.full_name}, ${v.staff_no}, ${v.job_title}, ${v.phone}, ${v.qualification}, ${v.started_on || null}, ${at}, ${at})
          ON CONFLICT (school_id, user_id) DO UPDATE SET full_name = excluded.full_name, staff_no = excluded.staff_no, job_title = excluded.job_title, phone = excluded.phone, qualification = excluded.qualification, started_on = excluded.started_on, updated_at = greatest(excluded.updated_at, p.updated_at + 1)
          WHERE p.updated_at = ${save.was} RETURNING user_id`);
        if (!done.length) throw new AppError(409, "Someone else changed one of these records just now. Check the list again. Nothing was saved.");
      }
      await kit.audit(tx, schoolId, user, "staff.import", "", { invited: invites.length, changed: changing.length });
      return { saved: true, counts, expiresAt: at + INVITE_LIFETIME, invites: invites.map(({ name, email, code }) => ({ name, email, code })) };
    }, { duplicate: "Another member of staff already has one of these staff numbers. Nothing was saved.", missing: "Choose a role, campus and department of this school." }));
  }

  /* ---------- downloads ---------- */

  const NAIRA = column => sql`(${column} / 100.0)::float8`, DAY = column => sql`to_char(to_timestamp(${column} / 1000.0) AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD')`;
  const PLACED = sql`LEFT JOIN gradepath.enrolments e ON e.student_id = s.id AND e.session_id = (SELECT t.session_id FROM gradepath.terms t WHERE t.school_id = gradepath.tenant_school() AND t.is_current) LEFT JOIN gradepath.classes c ON c.id = e.class_id LEFT JOIN gradepath.campuses k ON k.id = s.campus_id`;
  const inTerm = (column, term) => sql`${column} = ${term.id}`;
  /* Each needs the permission of the page its records are on. sql gives "k" (a unique key, for paging) and one column for each heading, in order. */
  const KINDS = {
    students: { name: "Students", need: "students.view", columns: ["Admission no", "Full name", "Class", "Gender", "Date of birth", "Campus", "Status"],
      sql: at => sql`SELECT s.id AS k, s.admission_no, s.full_name, c.name, s.gender, s.date_of_birth::text, k.name, s.status FROM gradepath.students s ${PLACED} WHERE s.school_id = gradepath.tenant_school() AND ${at(sql`s.campus_id`)}` },
    guardians: { name: "Parents and guardians", need: "guardians.manage", module: "parents", columns: ["Admission no", "Student", "Relationship", "Parent or guardian", "Email", "Phone", "Link"],
      sql: at => sql`SELECT l.guardian_id || ':' || l.student_id AS k, s.admission_no, s.full_name, l.relationship, g.full_name, g.email, g.phone, l.status FROM gradepath.guardian_links l JOIN gradepath.guardians g ON g.id = l.guardian_id JOIN gradepath.students s ON s.id = l.student_id WHERE l.school_id = gradepath.tenant_school() AND ${at(sql`s.campus_id`)}` },
    staff: { name: "Staff", need: "staff.view", columns: ["Email", "Full name", "Staff no", "Job title", "Phone", "Qualification", "Start date", "Role", "Campus", "Department", "Status"], placed: true,
      sql: () => sql`SELECT m.user_id AS k, u.email, coalesce(nullif(p.full_name, ''), u.display_name), p.staff_no, p.job_title, p.phone, p.qualification, p.started_on::text,
          concat_ws(', ', CASE WHEN bool_or(m.role = 'owner') THEN 'Owner' WHEN bool_or(m.role = 'admin') THEN 'Administrator, whole school' END, (SELECT string_agg(DISTINCT r.name, ', ') FROM gradepath.role_assignments a JOIN gradepath.roles r ON r.id = a.role_id WHERE a.school_id = gradepath.tenant_school() AND a.user_id = m.user_id AND a.revoked_at IS NULL)),
          k.name, d.name, coalesce(p.employment_status, 'active'), p.campus_id AS at_campus, p.department_id AS at_department
        FROM gradepath.school_memberships m JOIN gradepath.users u ON u.id = m.user_id LEFT JOIN gradepath.staff_profiles p ON p.user_id = m.user_id AND p.school_id = m.school_id LEFT JOIN gradepath.campuses k ON k.id = p.campus_id LEFT JOIN gradepath.departments d ON d.id = p.department_id
        WHERE m.school_id = gradepath.tenant_school() AND m.status IN ('active', 'suspended') AND m.role IN ('owner', 'admin', 'teacher') GROUP BY m.user_id, u.email, u.display_name, p.school_id, p.user_id, k.name, d.name` },
    classes: { name: "Classes and subjects", need: "academics.manage", columns: ["Class", "Level", "Campus", "Subject", "Teacher", "Form teacher", "Status"],
      sql: at => sql`SELECT c.id || ':' || coalesce(s.id, '') AS k, c.name, c.level, k.name, s.name, ${person(sql`cs.teacher_id`)}, ${person(sql`c.form_teacher_id`)}, c.status FROM gradepath.classes c JOIN gradepath.campuses k ON k.id = c.campus_id
        LEFT JOIN gradepath.class_subjects cs ON cs.class_id = c.id LEFT JOIN gradepath.subjects s ON s.id = cs.subject_id WHERE c.school_id = gradepath.tenant_school() AND ${at(sql`c.campus_id`)}` },
    scores: { name: "Scores", need: "results.view", term: true, columns: ["Admission no", "Student", "Class", "Subject", "Part", "Score", "Out of", "Results"],
      sql: (at, term) => sql`SELECT x.subject_id || ':' || x.student_id || ':' || x.component_id AS k, s.admission_no, s.full_name, c.name, b.name, p.name, x.score::float8, p.max_score, CASE l.status WHEN 'published' THEN 'published' WHEN 'locked' THEN 'locked' ELSE 'not final' END FROM gradepath.scores x JOIN gradepath.students s ON s.id = x.student_id
        JOIN gradepath.classes c ON c.id = x.class_id JOIN gradepath.subjects b ON b.id = x.subject_id JOIN gradepath.assessment_components p ON p.id = x.component_id LEFT JOIN gradepath.result_locks l ON l.term_id = x.term_id AND l.class_id = x.class_id WHERE x.school_id = gradepath.tenant_school() AND ${inTerm(sql`x.term_id`, term)} AND ${at(sql`c.campus_id`)}` },
    courses: { name: "Course scores", need: "results.view", module: "programmes", term: true, columns: ["Admission no", "Student", "Course", "Title", "Units", "Part", "Score", "Out of", "Results"],
      sql: (at, term) => sql`SELECT x.offering_id || ':' || x.student_id || ':' || x.component_id AS k, s.admission_no, s.full_name, c.code, c.title, c.units, p.name, x.score::float8, p.max_score, CASE o.status WHEN 'open' THEN 'not final' ELSE o.status END FROM gradepath.course_scores x JOIN gradepath.course_offerings o ON o.id = x.offering_id
        JOIN gradepath.courses c ON c.id = o.course_id JOIN gradepath.students s ON s.id = x.student_id JOIN gradepath.assessment_components p ON p.id = x.component_id WHERE x.school_id = gradepath.tenant_school() AND ${inTerm(sql`o.term_id`, term)} AND ${at(sql`o.campus_id`)}` },
    attendance: { name: "Attendance", need: "attendance.manage", module: "attendance", term: true, columns: ["Admission no", "Student", "Class", "Days marked", "Present", "Late", "Excused", "Absent"],
      sql: (at, term) => sql`SELECT m.student_id || ':' || r.class_id AS k, s.admission_no, s.full_name, c.name, count(*)::int, ${sql.join(["present", "late", "excused", "absent"].map(v => sql`count(*) FILTER (WHERE m.status = ${v})::int`), sql`, `)} FROM gradepath.attendance_marks m JOIN gradepath.attendance_registers r ON r.id = m.register_id
        JOIN gradepath.students s ON s.id = m.student_id JOIN gradepath.classes c ON c.id = r.class_id WHERE m.school_id = gradepath.tenant_school() AND ${inTerm(sql`r.term_id`, term)} AND ${at(sql`c.campus_id`)} GROUP BY m.student_id, r.class_id, s.admission_no, s.full_name, c.name` },
    invoices: { name: "Fee invoices", need: "finance.view", module: "finance", term: true, columns: ["Invoice", "Admission no", "Student", "Class", "Total (naira)", "Paid (naira)", "Balance (naira)", "Due", "Issued", "Status"],
      sql: (at, term) => sql`SELECT x.id AS k, x.number, x.admission_no, x.full_name, x.class_name, ${NAIRA(sql`x.total_kobo`)}, ${NAIRA(sql`x.paid`)}, CASE WHEN x.status = 'void' THEN 0 ELSE ${NAIRA(sql`(x.total_kobo - x.paid)`)} END, x.due, x.issued, CASE WHEN x.status = 'void' THEN 'cancelled' WHEN x.paid >= x.total_kobo THEN 'paid' WHEN x.paid > 0 THEN 'part-paid' ELSE 'unpaid' END
        FROM (SELECT i.id, i.number, i.status, i.total_kobo, i.due_on::text AS due, ${DAY(sql`i.issued_at`)} AS issued, s.admission_no, s.full_name, c.name AS class_name, coalesce((SELECT sum(gradepath.payment_kept(p.id, p.amount_kobo)) FROM gradepath.fee_payments p WHERE p.invoice_id = i.id AND p.reversed_at IS NULL), 0) AS paid
          FROM gradepath.invoices i JOIN gradepath.students s ON s.id = i.student_id LEFT JOIN gradepath.classes c ON c.id = i.class_id WHERE i.school_id = gradepath.tenant_school() AND ${inTerm(sql`i.term_id`, term)} AND ${at(sql`i.campus_id`)}) x` },
    payments: { name: "Fee payments", need: "finance.view", module: "finance", term: true, columns: ["Receipt", "Invoice", "Admission no", "Student", "Amount (naira)", "Kept after refunds (naira)", "Method", "Reference", "Paid on", "Status"],
      sql: (at, term) => sql`SELECT p.id AS k, p.receipt_number, i.number, s.admission_no, s.full_name, ${NAIRA(sql`p.amount_kobo`)}, CASE WHEN p.reversed_at IS NULL THEN ${NAIRA(sql`gradepath.payment_kept(p.id, p.amount_kobo)`)} ELSE 0 END, p.method, p.reference, p.paid_on::text, CASE WHEN p.reversed_at IS NOT NULL THEN 'reversed' WHEN p.reconciled_at IS NOT NULL THEN 'matched to bank' ELSE 'recorded' END
        FROM gradepath.fee_payments p JOIN gradepath.invoices i ON i.id = p.invoice_id JOIN gradepath.students s ON s.id = p.student_id WHERE p.school_id = gradepath.tenant_school() AND ${inTerm(sql`i.term_id`, term)} AND ${at(sql`i.campus_id`)}` },
    applications: { name: "Admission applications", need: "admissions.manage", module: "admissions", wide: true, columns: ["Reference", "Full name", "Gender", "Date of birth", "Level", "Previous school", "Parent or guardian", "Email", "Phone", "Received", "Status"],
      sql: () => sql`SELECT id AS k, reference, full_name, gender, date_of_birth::text, level, previous_school, guardian_name, guardian_email, guardian_phone, ${DAY(sql`created_at`)}, status FROM gradepath.applications WHERE school_id = gradepath.tenant_school()` }
  };
  function person(id) { return sql`(SELECT coalesce(nullif(sp.full_name, ''), nullif(su.display_name, ''), split_part(su.email, '@', 1)) FROM gradepath.users su LEFT JOIN gradepath.staff_profiles sp ON sp.user_id = su.id AND sp.school_id = gradepath.tenant_school() WHERE su.id = ${id})`; }

  const allowed = (kind, access, off) => !(kind.module && off.includes(kind.module)) && (kind.wide ? access.wide(kind.need) : access.can(kind.need));
  const switchedOff = async tx => (await one(tx, sql`SELECT gradepath.tenant_modules_off() AS off`)).off ?? [];

  /* What this person may download, and may import. */
  const choices = (user, schoolId) => tenancy.inSchool(user.id, schoolId, STAFF, async (tx, _roles, access) => {
    const off = await switchedOff(tx);
    return { students: { add: access.can("students.create"), change: access.can("students.edit"), most: MOST.students }, staff: { add: access.can("staff.manage"), change: access.can("staff.manage"), most: MOST.staff },
      downloads: Object.entries(KINDS).filter(([, kind]) => allowed(kind, access, off)).map(([id, kind]) => ({ id, name: kind.name, term: Boolean(kind.term) })) };
  });

  /* One page of a download, in the order of a key that can't shift while records change. The browser asks again with `next` until it is empty. */
  const download = (user, schoolId, id, { after = "", termId = "" } = {}) => tenancy.inSchool(user.id, schoolId, STAFF, async (tx, _roles, access) => {
    const kind = Object.hasOwn(KINDS, id) ? KINDS[id] : null; if (!kind) throw new AppError(404, "There is no such download.");
    if (!allowed(kind, access, await switchedOff(tx))) throw new AppError(403, "Your role here doesn't include this. Ask the school owner or an administrator.");
    const mine = access.campuses(kind.need), term = kind.term ? await kit.needTerm(tx, clean(termId, 64)) : null, heads = kind.columns.map((_, i) => sql.raw("c" + i));
    const extra = kind.placed ? sql`, at_campus, at_department` : sql``;
    const found = await rows(tx, sql`SELECT * FROM (${kind.sql(column => atCampus(column, mine), term)}) AS x(k, ${sql.join(heads, sql`, `)}${extra}) WHERE k COLLATE "C" > ${clean(after, 300)} ORDER BY k COLLATE "C" LIMIT ${PAGE + 1}`);
    const page = found.slice(0, PAGE), kept = kind.placed ? page.filter(r => r.k === user.id || access.covers(kind.need, r.at_campus, r.at_department)) : page;
    if (!after) await kit.audit(tx, schoolId, user, "data.download", "", { what: kind.name, term: term ? term.name + ", " + term.session_name : "" });
    return { name: kind.name, term: term ? term.name + ", " + term.session_name : "", columns: kind.columns, rows: kept.map(r => heads.map((_, i) => r["c" + i] ?? "")), next: found.length > PAGE ? page.at(-1).k : "" };
  });

  return { students, staff, choices, download };
}
