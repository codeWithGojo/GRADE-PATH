// Independent CBT centres: registration and review by GradePath, labs and devices, exams, sessions, candidates, bookings,
// invigilators, check-in, delivery and results. Attempts run on cbt.js, the same engine as the student CBT and School Box,
// with the clock and the marking on the server. A centre collects its own fees; staff record them here.
import { createRequire } from "node:module";
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { rows, one, num, text, hash, inList, EMAIL, guarded, kobo, page, secretCode, normalCode } from "./school-kit.mjs";

const require = createRequire(import.meta.url);
const CBT = require("../cbt.js"), Bank = require("../bank.js");
let packed;
const gradepathQuestions = () => packed ||= require("../bank-content.js").questions.map(q => Bank.normalizeQuestion({ ...q, passage: q.passage ?? require("../bank-content.js").passages[q.passageId]?.text })).filter(q => q.type === "objective" && !Bank.validateQuestion(q).length);

const MANAGERS = ["owner", "manager"], CREW = ["owner", "manager", "invigilator"];
const SLUG = /^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$/;
const noAccess = () => new AppError(403, "You don't have access to this centre.");
const phoneOf = value => { const phone = clean(value, 20); if (!/^\+?[0-9 ]{7,20}$/.test(phone)) throw new AppError(400, "Enter a phone number."); return phone; };
const SESSION_RULES = { centre_session_clash: "That lab already has a session at that time.", centre_session_capacity: "That's more seats than the lab has." };
const BOOKING_RULES = { centre_booking_seat: "That seat was just taken. Try again.", centre_booking_once: "This candidate is already booked on that session.", centre_booking_payment: "That payment reference is already recorded." };

export function createCentres(kit, { limits = null } = {}) {
  const { tenancy, now, newId } = kit;

  async function inCentre(user, centreId, allowed, work, { operate = false } = {}) {
    if (!user?.id || !centreId) throw noAccess();
    return tenancy.withContext({ userId: user.id, centreId }, async tx => {
      const held = await one(tx, sql`SELECT m.role, c.status, c.name FROM gradepath.centre_members m JOIN gradepath.centres c ON c.id = m.centre_id
        WHERE m.centre_id = ${centreId} AND m.user_id = ${user.id} AND m.status = 'active'`);
      if (!held || !allowed.includes(held.role)) throw noAccess();
      if (held.status === "suspended") throw new AppError(403, "GradePath has suspended this centre. Contact support.");
      if (operate && held.status !== "approved") throw new AppError(409, "GradePath must approve this centre first.");
      return work(tx, held.role, held);
    });
  }
  const audit = (tx, centreId, user, action, target = "", detail = {}) => tx.execute(sql`INSERT INTO gradepath.audit_log(id, centre_id, actor_id, action, target, detail, at)
    VALUES (${newId()}, ${centreId}, ${user?.id ?? null}, ${action}, ${target}, ${JSON.stringify(detail)}, ${now()})`);

  /* ---------- registration, profile and review ---------- */

  const centreView = c => ({ id: c.id, name: c.name, slug: c.slug, address: c.address, city: c.city, state: c.state, contactName: c.contact_name, email: c.email, phone: c.phone,
    registrationNo: c.registration_no, status: c.status, reviewNote: c.review_note, submittedAt: num(c.submitted_at), reviewedAt: num(c.reviewed_at) });

  function profileInput(input) {
    const p = { name: text(input.name, 120), address: text(input.address, 200), city: text(input.city, 60), state: text(input.state, 40), contactName: text(input.contactName, 80),
      email: clean(input.email, 120).toLowerCase(), phone: clean(input.phone, 20), registrationNo: text(input.registrationNo, 40) };
    if (p.name.length < 2) throw new AppError(400, "Enter the centre's name.");
    if (p.email && !EMAIL.test(p.email)) throw new AppError(400, "Check the email address.");
    if (!/^[0-9+ ]{0,20}$/.test(p.phone)) throw new AppError(400, "Phone numbers use digits, spaces and +.");
    return p;
  }

  async function create(user, input = {}) {
    const p = profileInput(input), slug = clean(input.slug, 40).toLowerCase(), id = newId();
    if (!SLUG.test(slug)) throw new AppError(400, "Use 3 to 40 lowercase letters, numbers or hyphens for the centre address.");
    return guarded(() => tenancy.withContext({ userId: user.id, centreId: id }, async tx => {
      await tx.execute(sql`INSERT INTO gradepath.centres(id, name, slug, address, city, state, contact_name, email, phone, registration_no, created_by, created_at, updated_at)
        VALUES (${id}, ${p.name}, ${slug}, ${p.address}, ${p.city}, ${p.state}, ${p.contactName}, ${p.email}, ${p.phone}, ${p.registrationNo}, ${user.id}, ${now()}, ${now()})`);
      await tx.execute(sql`INSERT INTO gradepath.centre_members(centre_id, user_id, role, full_name, created_at, updated_at) VALUES (${id}, ${user.id}, 'owner', ${p.contactName}, ${now()}, ${now()})`);
      await audit(tx, id, user, "centre.create", id, { name: p.name });
      return { centre: { id, name: p.name, slug, status: "draft", role: "owner" } };
    }), { duplicate: "That centre address is taken. Try another." });
  }

  const mine = user => tenancy.withContext({ userId: user.id }, async tx => ({ centres: (await rows(tx, sql`SELECT c.id, c.name, c.slug, c.status, m.role FROM gradepath.centre_members m
    JOIN gradepath.centres c ON c.id = m.centre_id WHERE m.user_id = ${user.id} AND m.status = 'active' ORDER BY c.name`)) }));

  const get = (user, id) => inCentre(user, id, CREW, async (tx, role) => ({ role, centre: centreView(await one(tx, sql`SELECT * FROM gradepath.centres WHERE id = ${id}`)) }));

  async function update(user, id, input = {}) {
    const p = profileInput(input);
    return inCentre(user, id, ["owner"], async (tx, _role, held) => {
      if (held.status === "approved") throw new AppError(409, "This profile is approved. Ask GradePath to change it.");
      const submit = input.submit === true;
      if (submit && (!p.address || !p.city || !p.state || !p.contactName || !p.email || !p.phone)) throw new AppError(400, "Fill in the address, city, state and contact details before sending for approval.");
      await tx.execute(sql`UPDATE gradepath.centres SET name = ${p.name}, address = ${p.address}, city = ${p.city}, state = ${p.state}, contact_name = ${p.contactName}, email = ${p.email}, phone = ${p.phone},
        registration_no = ${p.registrationNo}, status = ${submit ? "pending" : "draft"}, submitted_at = ${submit ? now() : null}, updated_at = ${now()} WHERE id = ${id}`);
      await audit(tx, id, user, submit ? "centre.submit" : "centre.update", id);
      return { centre: centreView(await one(tx, sql`SELECT * FROM gradepath.centres WHERE id = ${id}`)) };
    });
  }

  const listForReview = (user, query = {}) => tenancy.asPlatform(user.id, async tx => {
    const { limit, offset } = page(query), status = clean(query.status, 20);
    const list = await rows(tx, sql`SELECT c.*, u.email AS owner_email, (SELECT count(*)::int FROM gradepath.centre_labs l WHERE l.centre_id = c.id) AS labs,
        (SELECT count(*)::int FROM gradepath.centre_bookings b WHERE b.centre_id = c.id AND b.status <> 'cancelled') AS bookings
      FROM gradepath.centres c LEFT JOIN gradepath.users u ON u.id = c.created_by WHERE (${status} = '' OR c.status = ${status})
      ORDER BY (c.status = 'pending') DESC, c.submitted_at NULLS LAST, c.name LIMIT ${limit} OFFSET ${offset}`);
    return { centres: list.map(c => ({ ...centreView(c), ownerEmail: c.owner_email || "", labs: c.labs, bookings: c.bookings })) };
  });

  async function review(user, id, input = {}) {
    const next = input.status, note = clean(input.note, 500);
    const from = { approved: ["pending", "suspended"], rejected: ["pending"], suspended: ["approved"] }[next];
    if (!from) throw new AppError(400, "Choose approve, refuse, suspend or reactivate.");
    if (next !== "approved" && note.length < 3) throw new AppError(400, "Give a reason. The centre will see it.");
    return tenancy.asPlatform(user.id, async tx => {
      const row = await one(tx, sql`UPDATE gradepath.centres SET status = ${next}, review_note = ${note}, reviewed_by = ${user.id}, reviewed_at = ${now()}, updated_at = ${now()}
        WHERE id = ${String(id)} AND status IN (${inList(from)}) RETURNING *`);
      if (!row) throw new AppError(409, "That centre isn't waiting for this decision. Refresh the list.");
      await audit(tx, row.id, user, "centre." + next, row.id, { note });
      return { centre: centreView(row) };
    });
  }

  /* ---------- people ---------- */

  const people = (user, id) => inCentre(user, id, MANAGERS, async tx => ({
    members: (await rows(tx, sql`SELECT m.user_id, m.role, m.full_name, m.phone, u.email FROM gradepath.centre_members m JOIN gradepath.users u ON u.id = m.user_id
      WHERE m.centre_id = ${id} AND m.status = 'active' ORDER BY m.role DESC, m.full_name, u.email`)).map(m => ({ userId: m.user_id, role: m.role, name: m.full_name || m.email, email: m.email, phone: m.phone })),
    invites: (await rows(tx, sql`SELECT id, email, role, expires_at FROM gradepath.centre_invites WHERE centre_id = ${id} AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ${now()} ORDER BY created_at DESC`))
      .map(i => ({ id: i.id, email: i.email, role: i.role, expiresAt: num(i.expires_at) }))
  }));

  async function invite(user, id, input = {}) {
    const email = clean(input.email, 120).toLowerCase(), role = input.role === "manager" ? "manager" : "invigilator", phone = clean(input.phone, 20);
    if (!EMAIL.test(email)) throw new AppError(400, "Enter their email address.");
    if (!/^[0-9+ ]{0,20}$/.test(phone)) throw new AppError(400, "Phone numbers use digits, spaces and +.");
    const code = secretCode(), expiresAt = now() + 7 * 86_400_000;
    return inCentre(user, id, MANAGERS, async (tx, held) => {
      if (role === "manager" && held !== "owner") throw new AppError(403, "Only the centre's owner can invite managers.");
      const inviteId = newId();
      await tx.execute(sql`INSERT INTO gradepath.centre_invites(id, centre_id, email, role, full_name, phone, token_hash, expires_at, created_by, created_at)
        VALUES (${inviteId}, ${id}, ${email}, ${role}, ${text(input.fullName, 80)}, ${phone}, ${hash(code)}, ${expiresAt}, ${user.id}, ${now()})`);
      await audit(tx, id, user, "invite.create", inviteId, { email, role });
      return { code, email, role, expiresAt };
    });
  }

  async function acceptInvite(user, input = {}) {
    const digest = hash(normalCode(input.code)), bad = () => new AppError(400, "This invite code is wrong, used or expired. Ask the centre for a new one.");
    const found = await tenancy.withContext({ userId: user.id, credentialHash: digest }, tx => one(tx, sql`SELECT * FROM gradepath.centre_invites WHERE token_hash = ${digest}`));
    if (!found || found.accepted_at || found.revoked_at || !(num(found.expires_at) > now())) throw bad();
    if (found.email !== String(user.email || "").toLowerCase()) throw new AppError(403, "This invite is for " + found.email + ". Sign in with that email to accept it.");
    // The invited person isn't a member yet, so this one step runs in the platform context. Every id comes from the invite row.
    return tenancy.withContext({ userId: user.id, centreId: found.centre_id, platform: true }, async tx => {
      if (!await one(tx, sql`UPDATE gradepath.centre_invites SET accepted_at = ${now()} WHERE id = ${found.id} AND accepted_at IS NULL AND revoked_at IS NULL RETURNING id`)) throw bad();
      await tx.execute(sql`INSERT INTO gradepath.centre_members(centre_id, user_id, role, full_name, phone, created_at, updated_at) VALUES (${found.centre_id}, ${user.id}, ${found.role}, ${found.full_name}, ${found.phone}, ${now()}, ${now()})
        ON CONFLICT (centre_id, user_id) DO UPDATE SET status = 'active', role = CASE WHEN centre_members.role = 'owner' THEN 'owner' ELSE excluded.role END, updated_at = excluded.updated_at`);
      await audit(tx, found.centre_id, user, "invite.accept", found.id, { role: found.role });
      return { centreId: found.centre_id, role: found.role };
    });
  }

  const removeMember = (user, id, userId) => inCentre(user, id, MANAGERS, async (tx, held) => {
    const row = await one(tx, sql`SELECT role FROM gradepath.centre_members WHERE centre_id = ${id} AND user_id = ${String(userId)} AND status = 'active'`);
    if (!row) throw new AppError(404, "Person not found.");
    if (row.role === "owner" || (row.role === "manager" && held !== "owner")) throw new AppError(403, "Only the owner can remove a manager, and the owner can't be removed.");
    await tx.execute(sql`UPDATE gradepath.centre_members SET status = 'removed', updated_at = ${now()} WHERE centre_id = ${id} AND user_id = ${String(userId)}`);
    await audit(tx, id, user, "member.remove", String(userId), { role: row.role });
    return { removed: true };
  });

  /* ---------- labs and devices ---------- */

  const labs = (user, id) => inCentre(user, id, CREW, async tx => {
    const list = await rows(tx, sql`SELECT * FROM gradepath.centre_labs WHERE centre_id = ${id} ORDER BY name`);
    const devices = await rows(tx, sql`SELECT d.*, (SELECT m.issue FROM gradepath.device_maintenance m WHERE m.device_id = d.id AND m.resolved_at IS NULL ORDER BY m.reported_at DESC LIMIT 1) AS open_issue
      FROM gradepath.centre_devices d WHERE d.centre_id = ${id} AND d.status <> 'retired' ORDER BY d.label LIMIT 2000`);
    return { labs: list.map(l => { const own = devices.filter(d => d.lab_id === l.id); return { id: l.id, name: l.name, capacity: l.capacity, status: l.status,
      working: own.filter(d => d.status === "working").length, devices: own.map(d => ({ id: d.id, label: d.label, serialNo: d.serial_no, status: d.status, issue: d.open_issue || "" })) }; }) };
  });

  async function saveLab(user, id, labId, input = {}) {
    const name = text(input.name, 60), capacity = Number(input.capacity), status = ["maintenance", "closed"].includes(input.status) ? input.status : "active";
    if (!name) throw new AppError(400, "Name the lab.");
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 2000) throw new AppError(400, "Enter how many candidates fit, from 1 to 2,000.");
    return inCentre(user, id, MANAGERS, tx => guarded(async () => {
      if (labId) {
        const busy = await one(tx, sql`SELECT max(capacity)::int AS most FROM gradepath.centre_sessions WHERE lab_id = ${labId} AND status IN ('scheduled', 'running') AND ends_at > ${now()}`);
        if (busy.most && (capacity < busy.most || status !== "active")) throw new AppError(409, "This lab has upcoming sessions. Move or cancel them first.");
        if (!await one(tx, sql`UPDATE gradepath.centre_labs SET name = ${name}, capacity = ${capacity}, status = ${status}, updated_at = ${now()} WHERE id = ${labId} AND centre_id = ${id} RETURNING id`)) throw new AppError(404, "Lab not found.");
      } else {
        await limits?.checkCentre(tx, id, "labs", 1);
        labId = newId();
        await tx.execute(sql`INSERT INTO gradepath.centre_labs(id, centre_id, name, capacity, status, created_at, updated_at) VALUES (${labId}, ${id}, ${name}, ${capacity}, ${status}, ${now()}, ${now()})`);
      }
      await audit(tx, id, user, "lab.save", labId, { name, capacity, status });
      return { lab: { id: labId, name, capacity, status } };
    }, { duplicate: "There's already a lab with that name." }));
  }

  /* Adds one or many devices: labels "PC-01" to "PC-40" from { prefix, count }, or a single { label }. */
  async function addDevices(user, id, input = {}) {
    const count = input.count ? Number(input.count) : 1, prefix = text(input.prefix, 20);
    if (!Number.isInteger(count) || count < 1 || count > 200) throw new AppError(400, "Add 1 to 200 devices at a time.");
    const labels = input.count ? Array.from({ length: count }, (_, i) => (prefix || "PC") + "-" + String((Number(input.from) || 1) + i).padStart(2, "0")) : [text(input.label, 40)];
    if (!labels[0]) throw new AppError(400, "Name the device.");
    return inCentre(user, id, MANAGERS, tx => guarded(async () => {
      await limits?.checkCentre(tx, id, "devices", labels.length);
      await tx.execute(sql`INSERT INTO gradepath.centre_devices(id, centre_id, lab_id, label, serial_no, created_at, updated_at)
        VALUES ${sql.join(labels.map(label => sql`(${newId()}, ${id}, ${clean(input.labId, 64)}, ${label}, ${labels.length === 1 ? text(input.serialNo, 60) : ""}, ${now()}, ${now()})`), sql`, `)}`);
      await audit(tx, id, user, "device.add", "", { count: labels.length });
      return { added: labels.length };
    }, { duplicate: "One of those device names is already used.", missing: "Choose a lab of this centre." }));
  }

  /* Reporting a fault takes the device out of use; fixing it closes the open report. */
  async function deviceStatus(user, id, deviceId, input = {}) {
    const status = input.status, note = clean(input.note, 500);
    if (!["working", "faulty", "repair", "retired"].includes(status)) throw new AppError(400, "Choose a device status.");
    if (note.length < 3) throw new AppError(400, status === "working" ? "Say what was fixed." : "Describe the problem.");
    return inCentre(user, id, CREW, async (tx, role) => {
      if (status === "retired" && role === "invigilator") throw new AppError(403, "Only a manager can retire a device.");
      const device = await one(tx, sql`SELECT id, status FROM gradepath.centre_devices WHERE id = ${String(deviceId)} AND centre_id = ${id}`);
      if (!device) throw new AppError(404, "Device not found.");
      if (role === "invigilator" && status !== "faulty") throw new AppError(403, "Only a manager can change that.");
      if (status === "working") await tx.execute(sql`UPDATE gradepath.device_maintenance SET resolved_at = ${now()}, resolved_by = ${user.id}, resolution = ${note} WHERE device_id = ${device.id} AND resolved_at IS NULL`);
      else await tx.execute(sql`INSERT INTO gradepath.device_maintenance(id, centre_id, device_id, issue, reported_by, reported_at) VALUES (${newId()}, ${id}, ${device.id}, ${note}, ${user.id}, ${now()})`);
      // Invigilators record the fault; the row policy lets only managers change the device itself.
      if (role !== "invigilator") await tx.execute(sql`UPDATE gradepath.centre_devices SET status = ${status}, updated_at = ${now()} WHERE id = ${device.id}`);
      await audit(tx, id, user, "device." + status, device.id, { note });
      return { id: device.id, status: role === "invigilator" ? device.status : status, reported: true };
    });
  }

  /* ---------- questions and exams ---------- */

  async function subjectCounts(tx, id) {
    const packs = {};
    for (const q of gradepathQuestions()) packs[q.subject] = (packs[q.subject] || 0) + 1;
    const own = await rows(tx, sql`SELECT subject, count(*)::int AS n FROM gradepath.centre_questions WHERE centre_id = ${id} AND archived_at IS NULL GROUP BY subject ORDER BY subject`);
    return { gradepath: Object.entries(packs).sort().map(([subject, count]) => ({ subject, count })), centre: own.map(r => ({ subject: r.subject, count: r.n })) };
  }

  async function addQuestions(user, id, input = {}) {
    const list = (Array.isArray(input.questions) ? input.questions : []).slice(0, 500);
    if (!list.length) throw new AppError(400, "Add at least one question.");
    const ready = list.map((raw, index) => {
      const q = Bank.normalizeQuestion({ ...raw, id: newId(), type: "objective", source: { type: "teacher", name: "Set by the centre" } });
      const problems = Bank.validateQuestion(q);
      if (problems.length) throw new AppError(400, "Question " + (index + 1) + ": " + problems[0]);
      return q;
    });
    return inCentre(user, id, MANAGERS, async tx => {
      await tx.execute(sql`INSERT INTO gradepath.centre_questions(id, centre_id, subject, data, created_by, created_at)
        VALUES ${sql.join(ready.map(q => sql`(${q.id}, ${id}, ${q.subject}, ${JSON.stringify(q)}::jsonb, ${user.id}, ${now()})`), sql`, `)}`);
      await audit(tx, id, user, "question.add", "", { count: ready.length });
      return { added: ready.length, subjects: await subjectCounts(tx, id) };
    });
  }

  const examView = e => ({ id: e.id, title: e.title, instructions: e.instructions, source: e.source, subjects: e.subjects, minutes: e.minutes, fee: num(e.fee_kobo), showScore: e.show_score, status: e.status });
  const EXAM = sql.raw("id, title, instructions, source, subjects, minutes, fee_kobo, show_score, status");
  const exams = (user, id) => inCentre(user, id, CREW, async (tx, role) => ({
    exams: (await rows(tx, sql`SELECT ${EXAM} FROM gradepath.centre_exams WHERE centre_id = ${id} ORDER BY created_at DESC LIMIT 200`)).map(examView),
    subjects: role === "invigilator" ? null : await subjectCounts(tx, id)
  }));

  async function createExam(user, id, input = {}) {
    const title = text(input.title, 120), minutes = Number(input.minutes), source = input.source === "centre" ? "centre" : "gradepath";
    const subjects = (Array.isArray(input.subjects) ? input.subjects : []).slice(0, 10).map(s => ({ name: text(s?.name, 60), count: Number(s?.count) }));
    if (title.length < 2) throw new AppError(400, "Name the exam.");
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 300) throw new AppError(400, "Choose 5 to 300 minutes.");
    if (!subjects.length || new Set(subjects.map(s => s.name)).size !== subjects.length) throw new AppError(400, "Choose one or more different subjects.");
    if (subjects.some(s => !Number.isInteger(s.count) || s.count < 1 || s.count > 100)) throw new AppError(400, "Each subject needs 1 to 100 questions.");
    const fee = input.fee && Number(input.fee) !== 0 ? kobo(input.fee, "exam fee") : 0;
    return inCentre(user, id, MANAGERS, async tx => {
      const available = Object.fromEntries((await subjectCounts(tx, id))[source].map(s => [s.subject, s.count]));
      const short = subjects.find(s => (available[s.name] || 0) < s.count);
      if (short) throw new AppError(400, short.name + " has " + (available[short.name] || 0) + " questions here, not " + short.count + ".");
      await limits?.checkCentre(tx, id, "exams", 1);
      const examId = newId();
      await tx.execute(sql`INSERT INTO gradepath.centre_exams(id, centre_id, title, instructions, source, subjects, minutes, fee_kobo, show_score, created_by, created_at, updated_at)
        VALUES (${examId}, ${id}, ${title}, ${clean(input.instructions, 2000)}, ${source}, ${JSON.stringify(subjects)}::jsonb, ${minutes}, ${fee}, ${input.showScore === true}, ${user.id}, ${now()}, ${now()})`);
      await audit(tx, id, user, "exam.create", examId, { title });
      return { exam: examView(await one(tx, sql`SELECT ${EXAM} FROM gradepath.centre_exams WHERE id = ${examId}`)) };
    });
  }

  /* Opening picks the questions once and freezes them, so later changes to the bank never alter a running exam. */
  async function examStatus(user, id, examId, input = {}) {
    return inCentre(user, id, MANAGERS, async tx => {
      const exam = await one(tx, sql`SELECT id, source, subjects, status FROM gradepath.centre_exams WHERE id = ${String(examId)} AND centre_id = ${id} FOR UPDATE`);
      if (!exam) throw new AppError(404, "Exam not found.");
      if (input.status === "open" && exam.status === "draft") {
        const pool = exam.source === "gradepath" ? gradepathQuestions() : (await rows(tx, sql`SELECT data FROM gradepath.centre_questions WHERE centre_id = ${id} AND archived_at IS NULL`)).map(r => r.data);
        const paper = { subjects: [], questions: {} };
        for (const [index, subject] of exam.subjects.entries()) {
          const picked = Bank.shuffle(pool.filter(q => q.subject === subject.name), (now() + index) % 2147483647).slice(0, subject.count);
          if (picked.length < subject.count) throw new AppError(409, subject.name + " no longer has enough questions.");
          paper.subjects.push({ name: subject.name, questionIds: picked.map(q => q.id) });
          for (const q of picked) paper.questions[q.id] = q;
        }
        await tx.execute(sql`UPDATE gradepath.centre_exams SET status = 'open', paper = ${JSON.stringify(paper)}::jsonb, updated_at = ${now()} WHERE id = ${exam.id}`);
      } else if (input.status === "closed" && exam.status === "open") {
        if (await one(tx, sql`SELECT 1 AS live FROM gradepath.centre_sessions WHERE exam_id = ${exam.id} AND status IN ('scheduled', 'running') LIMIT 1`)) throw new AppError(409, "This exam still has sessions to run. Finish or cancel them first.");
        await tx.execute(sql`UPDATE gradepath.centre_exams SET status = 'closed', updated_at = ${now()} WHERE id = ${exam.id}`);
      } else throw new AppError(409, "This exam can't change to that from " + exam.status + ".");
      await audit(tx, id, user, "exam." + input.status, exam.id);
      return { exam: examView(await one(tx, sql`SELECT ${EXAM} FROM gradepath.centre_exams WHERE id = ${exam.id}`)) };
    });
  }

  /* ---------- sessions ---------- */

  const SESSIONS = sql`SELECT s.*, e.title, e.minutes, e.fee_kobo, l.name AS lab_name, (SELECT count(*)::int FROM gradepath.centre_bookings b WHERE b.session_id = s.id AND b.status <> 'cancelled') AS booked
    FROM gradepath.centre_sessions s JOIN gradepath.centre_exams e ON e.id = s.exam_id JOIN gradepath.centre_labs l ON l.id = s.lab_id`;
  const sessionView = s => ({ id: s.id, examId: s.exam_id, title: s.title, labId: s.lab_id, lab: s.lab_name, startsAt: num(s.starts_at), endsAt: num(s.ends_at), capacity: s.capacity, booked: s.booked, minutes: s.minutes, fee: num(s.fee_kobo), status: s.status });

  const sessions = (user, id, query = {}) => inCentre(user, id, CREW, async (tx, role) => {
    const { limit, offset } = page(query), upcoming = query.view === "past" ? false : true;
    const list = await rows(tx, sql`${SESSIONS} WHERE s.centre_id = ${id} AND ${upcoming ? sql`s.status IN ('scheduled', 'running')` : sql`s.status IN ('finished', 'cancelled')`}
      AND (${role !== "invigilator"} OR EXISTS (SELECT 1 FROM gradepath.centre_staffing x WHERE x.session_id = s.id AND x.user_id = ${user.id}))
      ORDER BY s.starts_at ${upcoming ? sql`ASC` : sql`DESC`}, s.id LIMIT ${limit} OFFSET ${offset}`);
    return { sessions: list.map(sessionView) };
  });

  async function schedule(user, id, sessionId, input = {}) {
    const startsAt = Number(input.startsAt), capacity = Number(input.capacity);
    if (!Number.isSafeInteger(startsAt) || startsAt < now()) throw new AppError(400, "Choose a start time in the future.");
    if (!Number.isInteger(capacity) || capacity < 1) throw new AppError(400, "Enter how many seats to offer.");
    return inCentre(user, id, MANAGERS, tx => guarded(async () => {
      const exam = await one(tx, sql`SELECT id, status, minutes FROM gradepath.centre_exams WHERE id = ${clean(input.examId, 64)} AND centre_id = ${id}`);
      if (exam?.status !== "open") throw new AppError(409, "Open the exam before scheduling it.");
      const lab = await one(tx, sql`SELECT status FROM gradepath.centre_labs WHERE id = ${clean(input.labId, 64)} AND centre_id = ${id}`);
      if (lab?.status !== "active") throw new AppError(409, "Choose a lab that is in use.");
      const endsAt = input.endsAt ? Number(input.endsAt) : startsAt + (exam.minutes + 30) * 60_000;
      if (!Number.isSafeInteger(endsAt) || endsAt < startsAt + exam.minutes * 60_000 || endsAt > startsAt + 12 * 3_600_000) throw new AppError(400, "Allow at least the exam's full time, and no more than 12 hours.");
      if (sessionId) {
        const old = await one(tx, sql`SELECT status, (SELECT max(seat)::int FROM gradepath.centre_bookings b WHERE b.session_id = s.id AND b.status <> 'cancelled') AS top FROM gradepath.centre_sessions s WHERE id = ${sessionId} AND centre_id = ${id} FOR UPDATE`);
        if (old?.status !== "scheduled") throw new AppError(409, "Only a session that hasn't started can be moved.");
        if (old.top > capacity) throw new AppError(409, "Seat " + old.top + " is already booked. Keep at least that many seats.");
        await tx.execute(sql`UPDATE gradepath.centre_sessions SET exam_id = ${exam.id}, lab_id = ${input.labId}, starts_at = ${startsAt}, ends_at = ${endsAt}, capacity = ${capacity}, updated_at = ${now()} WHERE id = ${sessionId}`);
      } else {
        sessionId = newId();
        await tx.execute(sql`INSERT INTO gradepath.centre_sessions(id, centre_id, exam_id, lab_id, starts_at, ends_at, capacity, created_by, created_at, updated_at)
          VALUES (${sessionId}, ${id}, ${exam.id}, ${input.labId}, ${startsAt}, ${endsAt}, ${capacity}, ${user.id}, ${now()}, ${now()})`);
      }
      await audit(tx, id, user, "session.schedule", sessionId, { startsAt, capacity });
      return { session: sessionView(await one(tx, sql`${SESSIONS} WHERE s.id = ${sessionId}`)) };
    }, { rules: SESSION_RULES, invalid: SESSION_RULES.centre_session_capacity }), { operate: true });
  }

  /* Invigilators act only on sessions they are assigned to. */
  async function needSession(tx, id, sessionId, user, role, lock = false) {
    const row = await one(tx, sql`SELECT * FROM gradepath.centre_sessions WHERE id = ${String(sessionId)} AND centre_id = ${id} ${lock ? sql`FOR UPDATE` : sql``}`);
    if (!row) throw new AppError(404, "Session not found.");
    if (role === "invigilator" && !await one(tx, sql`SELECT 1 AS ok FROM gradepath.centre_staffing WHERE session_id = ${row.id} AND user_id = ${user.id}`)) throw new AppError(403, "You aren't assigned to this session.");
    return row;
  }

  async function sessionStatus(user, id, sessionId, input = {}) {
    const next = input.status, reason = clean(input.reason, 200);
    return inCentre(user, id, CREW, async (tx, role) => {
      const s = await needSession(tx, id, sessionId, user, role, true);
      const ok = { running: ["scheduled"], finished: ["running"], cancelled: ["scheduled"] }[next]?.includes(s.status);
      if (!ok) throw new AppError(409, "This session is " + s.status + ".");
      if (next === "cancelled" && role === "invigilator") throw new AppError(403, "Only a manager can cancel a session.");
      if (next === "cancelled" && reason.length < 3) throw new AppError(400, "Say why the session is cancelled.");
      if (next === "running" && now() < num(s.starts_at) - 30 * 60_000) throw new AppError(409, "You can start a session from 30 minutes before its time.");
      if (next === "finished") {
        for (const attempt of await rows(tx, sql`SELECT a.* FROM gradepath.centre_attempts a JOIN gradepath.centre_bookings b ON b.id = a.booking_id WHERE b.session_id = ${s.id} AND a.submitted_at IS NULL FOR UPDATE OF a`)) await finish(tx, attempt, CBT.submit(advance(attempt), now(), true));
        await tx.execute(sql`UPDATE gradepath.centre_bookings SET status = 'no_show', updated_at = ${now()} WHERE session_id = ${s.id} AND status IN ('reserved', 'confirmed', 'checked_in')`);
      }
      await tx.execute(sql`UPDATE gradepath.centre_sessions SET status = ${next}, cancel_reason = ${reason}, started_at = coalesce(started_at, ${next === "running" ? now() : null}), finished_at = ${next === "finished" ? now() : null}, updated_at = ${now()} WHERE id = ${s.id}`);
      await audit(tx, id, user, "session." + next, s.id, { reason });
      return { session: sessionView(await one(tx, sql`${SESSIONS} WHERE s.id = ${s.id}`)) };
    }, { operate: true });
  }

  /* ---------- candidates and bookings ---------- */

  const BOOKINGS = sql`SELECT b.*, c.full_name, c.phone, c.email, c.registration_no, c.verification, c.verification_note, a.started_at, a.seen_at, a.submitted_at, a.score, a.max_score, a.state, a.extra_minutes
    FROM gradepath.centre_bookings b JOIN gradepath.centre_candidates c ON c.id = b.candidate_id LEFT JOIN gradepath.centre_attempts a ON a.booking_id = b.id`;
  const bookingView = b => ({ id: b.id, reference: b.reference, seat: b.seat, status: b.status, fee: num(b.fee_kobo), payment: b.payment, paymentReference: b.payment_reference, candidateId: b.candidate_id, fullName: b.full_name, phone: b.phone,
    registrationNo: b.registration_no, verification: b.verification, cancelReason: b.cancel_reason, startedAt: num(b.started_at), submittedAt: num(b.submitted_at), score: b.score, maxScore: b.max_score,
    answered: b.state ? Object.keys(b.state.answers).length : null, questions: b.state ? b.state.subjects.reduce((n, s) => n + s.questionIds.length, 0) : null,
    online: Boolean(b.seen_at && !b.submitted_at && now() - num(b.seen_at) < 60_000), leftMs: b.state && !b.submitted_at ? advance(b).remainingMs : null });

  const sessionDetail = (user, id, sessionId) => inCentre(user, id, CREW, async (tx, role) => {
    const s = await needSession(tx, id, sessionId, user, role);
    const crew = await rows(tx, sql`SELECT x.user_id, x.attendance, m.full_name, u.email FROM gradepath.centre_staffing x JOIN gradepath.centre_members m ON m.centre_id = x.centre_id AND m.user_id = x.user_id JOIN gradepath.users u ON u.id = x.user_id WHERE x.session_id = ${s.id} ORDER BY m.full_name`);
    const events = await rows(tx, sql`SELECT i.*, c.full_name FROM gradepath.centre_incidents i LEFT JOIN gradepath.centre_bookings b ON b.id = i.booking_id LEFT JOIN gradepath.centre_candidates c ON c.id = b.candidate_id WHERE i.session_id = ${s.id} ORDER BY i.at DESC`);
    return { role, session: sessionView(await one(tx, sql`${SESSIONS} WHERE s.id = ${s.id}`)), bookings: (await rows(tx, sql`${BOOKINGS} WHERE b.session_id = ${s.id} ORDER BY b.seat, b.created_at`)).map(bookingView),
      invigilators: crew.map(c => ({ userId: c.user_id, name: c.full_name || c.email.split("@")[0], attendance: c.attendance })),
      incidents: events.map(i => ({ id: i.id, severity: i.severity, detail: i.detail, at: num(i.at), candidate: i.full_name || "", resolution: i.resolution, resolved: Boolean(i.resolved_at) })) };
  });

  function candidateInput(input) {
    const fullName = text(input.fullName, 80), email = clean(input.email, 120).toLowerCase();
    if (fullName.length < 2) throw new AppError(400, "Enter the candidate's full name.");
    if (email && !EMAIL.test(email)) throw new AppError(400, "Check the email address.");
    return { fullName, email, phone: phoneOf(input.phone), registrationNo: text(input.registrationNo, 30).toUpperCase() };
  }

  /* Lowest free seat, with the session row locked so two bookings can't take the same one. */
  async function place(tx, centreId, sessionId, candidateId) {
    const s = await one(tx, sql`SELECT id, exam_id, capacity, status, starts_at FROM gradepath.centre_sessions WHERE id = ${clean(sessionId, 64)} AND centre_id = ${centreId} FOR UPDATE`);
    if (s?.status !== "scheduled" || num(s.starts_at) <= now()) throw new AppError(409, "That session isn't open for booking.");
    const { fee_kobo: fee } = await one(tx, sql`SELECT fee_kobo FROM gradepath.centre_exams WHERE id = ${s.exam_id} AND centre_id = ${centreId}`);
    const taken = new Set((await rows(tx, sql`SELECT seat FROM gradepath.centre_bookings WHERE session_id = ${s.id} AND status <> 'cancelled'`)).map(r => r.seat));
    let seat = 1;
    while (taken.has(seat)) seat++;
    if (seat > s.capacity) throw new AppError(409, "That session is full.");
    const code = secretCode(), reference = "CBT-" + secretCode(2).replace("-", ""), bookingId = newId(), free = num(fee) === 0;
    await tx.execute(sql`INSERT INTO gradepath.centre_bookings(id, centre_id, session_id, candidate_id, reference, token_hash, seat, status, fee_kobo, payment, created_at, updated_at)
      VALUES (${bookingId}, ${centreId}, ${s.id}, ${candidateId}, ${reference}, ${hash(code)}, ${seat}, ${free ? "confirmed" : "reserved"}, ${num(fee)}, ${free ? "waived" : "unpaid"}, ${now()}, ${now()})`);
    return { bookingId, reference, code, seat, fee: num(fee), status: free ? "confirmed" : "reserved", startsAt: num(s.starts_at) };
  }

  async function saveCandidate(tx, centreId, c) {
    if (c.registrationNo) {
      const known = await one(tx, sql`SELECT id, full_name FROM gradepath.centre_candidates WHERE centre_id = ${centreId} AND upper(registration_no) = ${c.registrationNo}`);
      if (known) {
        if (known.full_name.toLowerCase() !== c.fullName.toLowerCase()) throw new AppError(409, "That registration number belongs to a different name.");
        return known.id;
      }
    }
    const id = newId();
    await tx.execute(sql`INSERT INTO gradepath.centre_candidates(id, centre_id, full_name, email, phone, registration_no, created_at, updated_at) VALUES (${id}, ${centreId}, ${c.fullName}, ${c.email}, ${c.phone}, ${c.registrationNo}, ${now()}, ${now()})`);
    return id;
  }

  async function book(user, id, input = {}) {
    const fresh = input.candidateId ? null : candidateInput(input);
    return inCentre(user, id, MANAGERS, tx => guarded(async () => {
      const candidateId = fresh ? await saveCandidate(tx, id, fresh) : clean(input.candidateId, 64);
      const booking = await place(tx, id, input.sessionId, candidateId);
      await audit(tx, id, user, "booking.create", booking.bookingId, { reference: booking.reference });
      return { booking };
    }, { rules: BOOKING_RULES, missing: "Candidate not found." }), { operate: true });
  }

  const candidates = (user, id, query = {}) => inCentre(user, id, MANAGERS, async tx => {
    const { limit, offset } = page(query), search = "%" + clean(query.q, 60).toLowerCase().replace(/[%_\\]/g, "") + "%";
    const list = await rows(tx, sql`SELECT c.*, (SELECT count(*)::int FROM gradepath.centre_bookings b WHERE b.candidate_id = c.id AND b.status <> 'cancelled') AS bookings FROM gradepath.centre_candidates c
      WHERE c.centre_id = ${id} AND (lower(c.full_name) LIKE ${search} OR lower(c.registration_no) LIKE ${search} OR c.phone LIKE ${search}) ORDER BY c.created_at DESC, c.id LIMIT ${limit} OFFSET ${offset}`);
    return { candidates: list.map(c => ({ id: c.id, fullName: c.full_name, phone: c.phone, email: c.email, registrationNo: c.registration_no, verification: c.verification, note: c.verification_note, bookings: c.bookings })) };
  });

  async function verifyCandidate(user, id, candidateId, input = {}) {
    if (!["verified", "refused"].includes(input.verification)) throw new AppError(400, "Choose verified or refused.");
    const note = clean(input.note, 200);
    if (input.verification === "refused" && note.length < 3) throw new AppError(400, "Say why the identity check failed.");
    return inCentre(user, id, CREW, async (tx, role) => {
      if (role === "invigilator" && !await one(tx, sql`SELECT 1 AS ok FROM gradepath.centre_bookings b JOIN gradepath.centre_staffing x ON x.session_id = b.session_id AND x.user_id = ${user.id} WHERE b.candidate_id = ${String(candidateId)}`)) throw new AppError(403, "This candidate isn't in your session.");
      const row = await one(tx, sql`UPDATE gradepath.centre_candidates SET verification = ${input.verification}, verification_note = ${note}, verified_by = ${user.id}, verified_at = ${now()}, updated_at = ${now()} WHERE id = ${String(candidateId)} AND centre_id = ${id} RETURNING id, verification`);
      if (!row) throw new AppError(404, "Candidate not found.");
      await audit(tx, id, user, "candidate." + input.verification, row.id, { note });
      return row;
    });
  }

  async function needBooking(tx, id, bookingId, user, role) {
    const b = await one(tx, sql`SELECT b.*, c.verification, s.status AS session_status, s.starts_at FROM gradepath.centre_bookings b JOIN gradepath.centre_candidates c ON c.id = b.candidate_id JOIN gradepath.centre_sessions s ON s.id = b.session_id
      WHERE b.id = ${String(bookingId)} AND b.centre_id = ${id} FOR UPDATE OF b`);
    if (!b) throw new AppError(404, "Booking not found.");
    if (role === "invigilator") await needSession(tx, id, b.session_id, user, role);
    return b;
  }

  async function bookingAction(user, id, bookingId, action, input = {}) {
    return inCentre(user, id, CREW, (tx, role) => guarded(async () => {
      const b = await needBooking(tx, id, bookingId, user, role), manager = role !== "invigilator";
      const set = values => tx.execute(sql`UPDATE gradepath.centre_bookings SET ${values}, updated_at = ${now()} WHERE id = ${b.id}`);
      const before = ["reserved", "confirmed"].includes(b.status);
      let extra = {};
      if (!manager && action !== "check-in" && action !== "extend") throw new AppError(403, "Only a manager can do this.");
      if (action === "payment") {
        const method = input.method, reference = text(input.reference, 80), waived = input.waive === true;
        if (b.payment !== "unpaid" || b.status === "cancelled") throw new AppError(409, "This booking's payment is already settled.");
        if (!waived && !["cash", "transfer", "pos", "other"].includes(method)) throw new AppError(400, "Choose how it was paid.");
        if (!waived && ["transfer", "pos"].includes(method) && reference.length < 3) throw new AppError(400, "Enter the bank or POS reference.");
        await set(sql`payment = ${waived ? "waived" : "paid"}, payment_method = ${waived ? "" : method}, payment_reference = ${waived ? "" : reference}, payment_by = ${user.id}, payment_at = ${now()}, status = CASE WHEN status = 'reserved' THEN 'confirmed' ELSE status END`);
      } else if (action === "refund") {
        if (b.payment !== "paid" || b.status !== "cancelled") throw new AppError(409, "Cancel a paid booking before recording its refund.");
        await set(sql`payment = 'refunded'`);
      } else if (action === "cancel") {
        const reason = clean(input.reason, 200);
        if (!before) throw new AppError(409, "This booking can't be cancelled now.");
        if (reason.length < 3) throw new AppError(400, "Say why the booking is cancelled.");
        await set(sql`status = 'cancelled', cancel_reason = ${reason}`);
      } else if (action === "move") {
        if (!before) throw new AppError(409, "This booking can't be moved now.");
        const target = await one(tx, sql`SELECT s.id, s.exam_id, s.capacity, s.status, s.starts_at FROM gradepath.centre_sessions s WHERE s.id = ${clean(input.sessionId, 64)} AND s.centre_id = ${id} FOR UPDATE`);
        const from = await one(tx, sql`SELECT exam_id FROM gradepath.centre_sessions WHERE id = ${b.session_id}`);
        if (target?.status !== "scheduled" || num(target.starts_at) <= now() || target.id === b.session_id) throw new AppError(409, "Choose another session that hasn't started.");
        if (target.exam_id !== from.exam_id) throw new AppError(409, "Choose a session of the same exam.");
        const taken = new Set((await rows(tx, sql`SELECT seat FROM gradepath.centre_bookings WHERE session_id = ${target.id} AND status <> 'cancelled'`)).map(r => r.seat));
        let seat = 1; while (taken.has(seat)) seat++;
        if (seat > target.capacity) throw new AppError(409, "That session is full.");
        await set(sql`session_id = ${target.id}, seat = ${seat}`);
      } else if (action === "check-in") {
        if (b.status !== "confirmed") throw new AppError(409, b.status === "reserved" ? "Settle the payment before checking in." : "This booking is " + b.status.replace("_", " ") + ".");
        if (b.verification !== "verified") throw new AppError(409, "Check the candidate's identity first.");
        if (!["scheduled", "running"].includes(b.session_status) || now() < num(b.starts_at) - 2 * 3_600_000) throw new AppError(409, "Check-in opens two hours before the session.");
        await set(sql`status = 'checked_in', checked_in_at = ${now()}`);
      } else if (action === "seat") {
        const seat = Number(input.seat), room = await one(tx, sql`SELECT capacity FROM gradepath.centre_sessions WHERE id = ${b.session_id}`);
        if (!Number.isInteger(seat) || seat < 1 || seat > room.capacity) throw new AppError(400, "Choose a seat from 1 to " + room.capacity + ".");
        if (!["reserved", "confirmed", "checked_in"].includes(b.status)) throw new AppError(409, "The seat can't change now.");
        await set(sql`seat = ${seat}`);
      } else if (action === "new-code") {
        if (["cancelled", "completed", "no_show"].includes(b.status)) throw new AppError(409, "This booking is finished.");
        extra.code = secretCode();
        await set(sql`token_hash = ${hash(extra.code)}`);
      } else if (action === "extend") {
        const minutes = Number(input.minutes);
        if (!Number.isInteger(minutes) || minutes < 1 || minutes > 60) throw new AppError(400, "Add 1 to 60 minutes.");
        const attempt = await one(tx, sql`SELECT * FROM gradepath.centre_attempts WHERE booking_id = ${b.id} AND submitted_at IS NULL FOR UPDATE`);
        if (!attempt || attempt.extra_minutes + minutes > 180) throw new AppError(409, attempt ? "That's more extra time than allowed." : "This candidate isn't writing.");
        const state = advance(attempt); state.remainingMs += minutes * 60_000;
        await tx.execute(sql`UPDATE gradepath.centre_attempts SET state = ${JSON.stringify(state)}::jsonb, extra_minutes = extra_minutes + ${minutes} WHERE id = ${attempt.id}`);
      } else throw new AppError(404, "Page not found.");
      await audit(tx, id, user, "booking." + action, b.id, { reference: b.reference, ...(input.reason ? { reason: clean(input.reason, 200) } : {}) });
      return { booking: bookingView(await one(tx, sql`${BOOKINGS} WHERE b.id = ${b.id}`)), ...extra };
    }, { rules: BOOKING_RULES }), { operate: true });
  }

  /* ---------- invigilators and incidents ---------- */

  async function assign(user, id, sessionId, input = {}) {
    const ids = [...new Set((Array.isArray(input.userIds) ? input.userIds : []).map(String))].slice(0, 50);
    return inCentre(user, id, MANAGERS, tx => guarded(async () => {
      const s = await needSession(tx, id, sessionId, user, "manager", true);
      if (!["scheduled", "running"].includes(s.status)) throw new AppError(409, "This session is over.");
      for (const userId of ids) {
        const clash = await one(tx, sql`SELECT e.title FROM gradepath.centre_staffing x JOIN gradepath.centre_sessions o ON o.id = x.session_id JOIN gradepath.centre_exams e ON e.id = o.exam_id
          WHERE x.user_id = ${userId} AND x.centre_id = ${id} AND o.id <> ${s.id} AND o.status IN ('scheduled', 'running') AND o.starts_at < ${num(s.ends_at)} AND o.ends_at > ${num(s.starts_at)}`);
        if (clash) throw new AppError(409, "Someone you chose is already supervising " + clash.title + " at that time.");
        if (!await one(tx, sql`SELECT 1 AS ok FROM gradepath.centre_members WHERE centre_id = ${id} AND user_id = ${userId} AND status = 'active'`)) throw new AppError(400, "Choose people who work at this centre.");
      }
      await tx.execute(sql`DELETE FROM gradepath.centre_staffing WHERE session_id = ${s.id} AND attendance = 'expected' ${ids.length ? sql`AND user_id NOT IN (${inList(ids)})` : sql``}`);
      for (const userId of ids) await tx.execute(sql`INSERT INTO gradepath.centre_staffing(centre_id, session_id, user_id, assigned_by, created_at) VALUES (${id}, ${s.id}, ${userId}, ${user.id}, ${now()}) ON CONFLICT DO NOTHING`);
      await audit(tx, id, user, "session.assign", s.id, { count: ids.length });
      return { assigned: ids.length };
    }), { operate: true });
  }

  const markInvigilator = (user, id, sessionId, input = {}) => inCentre(user, id, CREW, async (tx, role) => {
    const s = await needSession(tx, id, sessionId, user, role), userId = role === "invigilator" ? user.id : String(input.userId || user.id);
    const status = role === "invigilator" ? "present" : input.attendance;
    if (!["present", "absent"].includes(status)) throw new AppError(400, "Choose present or absent.");
    if (role === "invigilator" && (now() < num(s.starts_at) - 2 * 3_600_000 || now() > num(s.ends_at))) throw new AppError(409, "You can sign in from two hours before the session until it ends.");
    if (!await one(tx, sql`UPDATE gradepath.centre_staffing SET attendance = ${status}, marked_at = ${now()} WHERE session_id = ${s.id} AND user_id = ${userId} RETURNING user_id`)) throw new AppError(404, "That person isn't assigned to this session.");
    await audit(tx, id, user, "invigilator." + status, userId, { sessionId: s.id });
    return { userId, attendance: status };
  });

  async function report(user, id, sessionId, input = {}) {
    const detail = clean(input.detail, 1000), severity = ["minor", "serious"].includes(input.severity) ? input.severity : "note";
    if (detail.length < 3) throw new AppError(400, "Describe what happened.");
    return inCentre(user, id, CREW, (tx, role) => guarded(async () => {
      const s = await needSession(tx, id, sessionId, user, role), incidentId = newId(), bookingId = clean(input.bookingId, 64) || null;
      if (bookingId && !await one(tx, sql`SELECT 1 AS ok FROM gradepath.centre_bookings WHERE id = ${bookingId} AND session_id = ${s.id}`)) throw new AppError(400, "That candidate isn't in this session.");
      await tx.execute(sql`INSERT INTO gradepath.centre_incidents(id, centre_id, session_id, booking_id, severity, detail, reported_by, at) VALUES (${incidentId}, ${id}, ${s.id}, ${bookingId}, ${severity}, ${detail}, ${user.id}, ${now()})`);
      await audit(tx, id, user, "incident.report", incidentId, { severity });
      return { id: incidentId, severity };
    }));
  }
  const resolveIncident = (user, id, incidentId, input = {}) => inCentre(user, id, MANAGERS, async tx => {
    const note = clean(input.resolution, 500);
    if (note.length < 3) throw new AppError(400, "Say how it was resolved.");
    const row = await one(tx, sql`UPDATE gradepath.centre_incidents SET resolution = ${note}, resolved_by = ${user.id}, resolved_at = ${now()} WHERE id = ${String(incidentId)} AND centre_id = ${id} AND resolved_at IS NULL RETURNING id`);
    if (!row) throw new AppError(404, "Open incident not found.");
    await audit(tx, id, user, "incident.resolve", row.id);
    return { id: row.id, resolved: true };
  });

  /* ---------- dashboard, results and activity ---------- */

  const dashboard = (user, id) => inCentre(user, id, CREW, async (tx, role) => {
    const next = (await rows(tx, sql`${SESSIONS} WHERE s.centre_id = ${id} AND s.status IN ('scheduled', 'running') AND (${role !== "invigilator"} OR EXISTS (SELECT 1 FROM gradepath.centre_staffing x WHERE x.session_id = s.id AND x.user_id = ${user.id}))
      ORDER BY s.starts_at LIMIT 8`)).map(sessionView);
    if (role === "invigilator") return { role, sessions: next };
    const since = now() - 30 * 86_400_000;
    const totals = await one(tx, sql`SELECT (SELECT count(*)::int FROM gradepath.centre_candidates WHERE centre_id = ${id}) AS candidates,
      (SELECT count(*)::int FROM gradepath.centre_sessions WHERE centre_id = ${id} AND status = 'running') AS running,
      (SELECT coalesce(sum(capacity), 0)::int FROM gradepath.centre_labs WHERE centre_id = ${id} AND status = 'active') AS seats,
      (SELECT count(*)::int FROM gradepath.centre_devices WHERE centre_id = ${id} AND status IN ('faulty', 'repair')) AS faulty,
      (SELECT coalesce(sum(fee_kobo), 0)::bigint FROM gradepath.centre_bookings WHERE centre_id = ${id} AND payment = 'paid' AND payment_at >= ${since}) AS revenue,
      (SELECT coalesce(sum(fee_kobo), 0)::bigint FROM gradepath.centre_bookings WHERE centre_id = ${id} AND payment = 'unpaid' AND status <> 'cancelled') AS outstanding,
      (SELECT count(*)::int FROM gradepath.centre_incidents WHERE centre_id = ${id} AND resolved_at IS NULL) AS incidents`);
    const usage = await rows(tx, sql`SELECT l.name, count(DISTINCT s.id)::int AS sessions, coalesce(sum(s.capacity), 0)::int AS offered,
        coalesce(sum((SELECT count(*) FROM gradepath.centre_bookings b WHERE b.session_id = s.id AND b.status = 'completed')), 0)::int AS used
      FROM gradepath.centre_labs l LEFT JOIN gradepath.centre_sessions s ON s.lab_id = l.id AND s.status = 'finished' AND s.starts_at >= ${since} WHERE l.centre_id = ${id} AND l.status <> 'closed' GROUP BY l.id, l.name ORDER BY l.name`);
    const names = await rows(tx, sql`SELECT a.action, a.at, u.email, m.full_name FROM gradepath.audit_log a LEFT JOIN gradepath.users u ON u.id = a.actor_id LEFT JOIN gradepath.centre_members m ON m.user_id = a.actor_id AND m.centre_id = a.centre_id
      WHERE a.centre_id = ${id} ORDER BY a.at DESC, a.id LIMIT 10`);
    return { role, sessions: next, ...totals, revenue: num(totals.revenue), outstanding: num(totals.outstanding),
      labs: usage.map(u => ({ name: u.name, sessions: u.sessions, seats: u.offered, used: u.used, rate: u.offered ? Math.round(u.used / u.offered * 1000) / 10 : null })),
      activity: names.map(a => ({ action: a.action, at: num(a.at), by: a.full_name || (a.email ? a.email.split("@")[0] : "Candidate") })) };
  });

  const results = (user, id, query = {}) => inCentre(user, id, MANAGERS, async tx => {
    const { limit, offset } = page(query, 500), examId = clean(query.examId, 64);
    const list = await rows(tx, sql`SELECT b.reference, b.seat, c.full_name, c.registration_no, a.score, a.max_score, a.submitted_at, a.detail, s.starts_at, e.title FROM gradepath.centre_attempts a JOIN gradepath.centre_bookings b ON b.id = a.booking_id
      JOIN gradepath.centre_candidates c ON c.id = b.candidate_id JOIN gradepath.centre_sessions s ON s.id = b.session_id JOIN gradepath.centre_exams e ON e.id = s.exam_id
      WHERE a.centre_id = ${id} AND a.submitted_at IS NOT NULL AND (${examId} = '' OR e.id = ${examId}) ORDER BY e.title, a.score DESC, c.full_name LIMIT ${limit} OFFSET ${offset}`);
    return { results: list.map(r => ({ reference: r.reference, seat: r.seat, fullName: r.full_name, registrationNo: r.registration_no, exam: r.title, score: r.score, maxScore: r.max_score, submittedAt: num(r.submitted_at),
      subjects: r.detail.subjects.map(s => ({ name: s.name, score: s.score, correct: s.correct, total: s.total })) })) };
  });

  const activity = (user, id, query = {}) => inCentre(user, id, MANAGERS, async tx => {
    const { limit, offset } = page(query);
    return { activity: (await rows(tx, sql`SELECT a.action, a.target, a.detail, a.at, u.email FROM gradepath.audit_log a LEFT JOIN gradepath.users u ON u.id = a.actor_id WHERE a.centre_id = ${id} ORDER BY a.at DESC, a.id LIMIT ${limit} OFFSET ${offset}`))
      .map(a => ({ action: a.action, target: a.target, detail: JSON.parse(a.detail || "{}"), at: num(a.at), by: a.email || "" })) };
  });

  /* ---------- public side ---------- */

  async function bySlug(slug) {
    const centre = await tenancy.withContext({ platform: true }, tx => one(tx, sql`SELECT id, name, address, city, state, phone FROM gradepath.centres WHERE slug = ${clean(slug, 40).toLowerCase()} AND status = 'approved'`));
    if (!centre) throw new AppError(404, "We can't find that centre.");
    return centre;
  }
  /* What anyone may see before booking: centre contact details and sessions with free seats. No candidate data. */
  async function publicPage(slug) {
    const centre = await bySlug(slug);
    const list = await tenancy.withContext({ platform: true }, tx => rows(tx, sql`${SESSIONS} WHERE s.centre_id = ${centre.id} AND s.status = 'scheduled' AND s.starts_at > ${now()} AND e.status = 'open' ORDER BY s.starts_at LIMIT 50`));
    return { centre: { name: centre.name, address: [centre.address, centre.city, centre.state].filter(Boolean).join(", "), phone: centre.phone },
      sessions: list.map(s => ({ id: s.id, title: s.title, startsAt: num(s.starts_at), minutes: s.minutes, fee: num(s.fee_kobo), seatsLeft: Math.max(0, s.capacity - s.booked) })) };
  }
  async function publicBook(slug, input = {}) {
    const c = candidateInput(input);
    if (input.consent !== true) throw new AppError(400, "Tick the box to let the centre use these details for your booking.");
    const centre = await bySlug(slug);
    // Someone without an account can't pass the member policies, so this runs in the platform context. The centre comes from
    // the address, and every query names it.
    return guarded(() => tenancy.withContext({ centreId: centre.id, platform: true }, async tx => {
      if (c.registrationNo && await one(tx, sql`SELECT 1 AS used FROM gradepath.centre_candidates WHERE centre_id = ${centre.id} AND upper(registration_no) = ${c.registrationNo}`)) throw new AppError(409, "That registration number is already on file. Contact the centre to book again.");
      const booking = await place(tx, centre.id, input.sessionId, await saveCandidate(tx, centre.id, c));
      await audit(tx, centre.id, null, "booking.online", booking.bookingId, { reference: booking.reference });
      const { bookingId, ...shown } = booking;
      return { centre: centre.name, ...shown };
    }), { rules: BOOKING_RULES });
  }

  /* ---------- the candidate's exam, reached with the booking's private code ---------- */

  function advance(attempt) { return CBT.tick(attempt.state, now(), Infinity); }
  async function finish(tx, attempt, state, paper = null) {
    paper ||= (await one(tx, sql`SELECT e.paper FROM gradepath.centre_exams e JOIN gradepath.centre_sessions s ON s.exam_id = e.id JOIN gradepath.centre_bookings b ON b.session_id = s.id WHERE b.id = ${attempt.booking_id}`)).paper;
    const result = CBT.score(state, paper.questions);
    await tx.execute(sql`UPDATE gradepath.centre_attempts SET state = ${JSON.stringify(state)}::jsonb, submitted_at = ${now()}, seen_at = ${now()}, score = ${result.total}, max_score = ${result.max}, detail = ${JSON.stringify(result)}::jsonb WHERE id = ${attempt.id} AND submitted_at IS NULL`);
    await tx.execute(sql`UPDATE gradepath.centre_bookings SET status = 'completed', updated_at = ${now()} WHERE id = ${attempt.booking_id}`);
    return result;
  }

  async function asCandidate(code, work) {
    const digest = hash(normalCode(code));
    const booking = await tenancy.withContext({ credentialHash: digest }, tx => one(tx, sql`SELECT id, centre_id, session_id, candidate_id FROM gradepath.centre_bookings WHERE token_hash = ${digest}`));
    if (!booking) throw new AppError(404, "That exam code isn't right. Check it with the invigilator.");
    // Session and candidate rows are for members only, so read just what this booking needs before the main step.
    const about = await tenancy.withContext({ centreId: booking.centre_id, platform: true }, tx => one(tx, sql`SELECT s.id AS session_id, s.status, s.starts_at, e.title, e.instructions, e.minutes, e.show_score, e.paper, l.name AS lab, c.full_name
      FROM gradepath.centre_sessions s JOIN gradepath.centre_exams e ON e.id = s.exam_id JOIN gradepath.centre_labs l ON l.id = s.lab_id JOIN gradepath.centre_candidates c ON c.id = ${booking.candidate_id} WHERE s.id = ${booking.session_id} AND s.centre_id = ${booking.centre_id}`));
    return tenancy.withContext({ centreId: booking.centre_id, credentialHash: digest }, async tx => {
      const b = await one(tx, sql`SELECT * FROM gradepath.centre_bookings WHERE id = ${booking.id} FOR UPDATE`);
      if (!b || b.session_id !== about.session_id) throw new AppError(409, "Your booking just changed. Enter the code again.");
      const centre = await one(tx, sql`SELECT name, status FROM gradepath.centres WHERE id = ${b.centre_id}`);
      if (centre.status !== "approved") throw new AppError(403, "This centre isn't running exams right now.");
      const attempt = await one(tx, sql`SELECT * FROM gradepath.centre_attempts WHERE booking_id = ${b.id} FOR UPDATE`);
      return work(tx, { b, centre, about, attempt });
    });
  }
  const shown = q => ({ id: q.id, stem: q.stem, options: q.options, passage: q.passage, image: q.image });

  async function view(tx, { b, centre, about, attempt }, withPaper = true) {
    const base = { centre: centre.name, reference: b.reference, candidate: about.full_name, seat: b.seat, lab: about.lab, exam: about.title, instructions: about.instructions, minutes: about.minutes, startsAt: num(about.starts_at), booking: b.status, payment: b.payment, session: about.status };
    if (!attempt) return { ...base, phase: b.status === "checked_in" && about.status === "running" ? "ready" : "waiting" };
    let state = attempt.state, done = Boolean(attempt.submitted_at), result = attempt.detail;
    if (!done) { state = advance(attempt); if (state.submitted) { result = await finish(tx, attempt, state, about.paper); done = true; } }
    if (done) return { ...base, phase: "finished", ...(about.show_score ? { score: result.total, maxScore: result.max, subjects: result.subjects.map(s => ({ name: s.name, score: s.score })) } : {}) };
    const paper = withPaper ? about.paper : null;
    return { ...base, phase: "writing", leftMs: state.remainingMs, answers: state.answers, subjects: state.subjects.map(s => ({ name: s.name, questions: paper ? s.questionIds.map(q => shown(paper.questions[q])) : s.questionIds })) };
  }

  const candidateView = input => asCandidate(input?.code, (tx, all) => view(tx, all));

  const begin = input => asCandidate(input?.code, async (tx, all) => {
    const { b, about } = all;
    if (all.attempt) return view(tx, all); // a refresh or a second device continues the same attempt
    if (b.status !== "checked_in" || about.status !== "running") throw new AppError(409, "Wait for the invigilator to check you in and start the session.");
    const paper = about.paper, seed = parseInt(hash(b.id).slice(0, 7), 16);
    const state = CBT.createSession({ subjects: paper.subjects.map((s, i) => ({ name: s.name, questionIds: Bank.shuffle(s.questionIds, seed + i) })), minutes: about.minutes, now: now(), mode: "practice", label: about.title });
    all.attempt = { id: newId(), booking_id: b.id, state, submitted_at: null };
    await tx.execute(sql`INSERT INTO gradepath.centre_attempts(id, centre_id, booking_id, state, started_at, seen_at) VALUES (${all.attempt.id}, ${b.centre_id}, ${b.id}, ${JSON.stringify(state)}::jsonb, ${now()}, ${now()})`);
    await tx.execute(sql`UPDATE gradepath.centre_bookings SET status = 'writing', updated_at = ${now()} WHERE id = ${b.id}`);
    b.status = "writing";
    return view(tx, all);
  });

  /* answers: { questionId: choice | null }. Safe to send again after a lost reply: the same answers give the same state. */
  const save = input => asCandidate(input?.code, async (tx, all) => {
    const { attempt } = all;
    if (!attempt) throw new AppError(409, "Start the exam first.");
    if (attempt.submitted_at) return { finished: true, ...await view(tx, all, false) };
    let state = advance(attempt);
    if (!state.submitted) {
      const known = new Set(state.subjects.flatMap(s => s.questionIds)), paper = all.about.paper;
      for (const [questionId, choice] of Object.entries(input.answers && typeof input.answers === "object" ? input.answers : {}).slice(0, 400)) {
        if (!known.has(questionId)) continue;
        if (choice === null) delete state.answers[questionId];
        else if (Number.isInteger(choice) && choice >= 0 && choice < paper.questions[questionId].options.length) state.answers[questionId] = choice;
      }
      state.updatedAt = now();
      if (input.submit === true) state = CBT.submit(state, now());
    }
    if (state.submitted) { all.attempt = { ...attempt, state, detail: await finish(tx, attempt, state, all.about.paper), submitted_at: now() }; return { finished: true, ...await view(tx, all, false) }; }
    await tx.execute(sql`UPDATE gradepath.centre_attempts SET state = ${JSON.stringify(state)}::jsonb, seen_at = ${now()} WHERE id = ${attempt.id}`);
    return { finished: false, saved: Object.keys(state.answers).length, leftMs: state.remainingMs };
  });

  return { create, mine, get, update, listForReview, review, people, invite, acceptInvite, removeMember, labs, saveLab, addDevices, deviceStatus, addQuestions, exams, createExam, examStatus,
    sessions, schedule, sessionStatus, sessionDetail, book, candidates, verifyCandidate, bookingAction, assign, markInvigilator, report, resolveIncident, dashboard, results, activity,
    publicPage, publicBook, candidateView, begin, save };
}
