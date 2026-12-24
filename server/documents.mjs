// The Document Centre (migration 026): letters and certificates from a school's own templates, transcripts and fee statements.
// Everything in a document is read from the school's records when it is issued and then kept as it was. Report cards, invoices, receipts
// and payslips stay on their own pages. The database checks every permission again. docs/DOCUMENT_CENTRE.md.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { STAFF, rows, one, num, text, guarded, lagosDay, staffName, page, inList } from "./school-kit.mjs";

/* The details a template can ask for, and what each is called when it's missing. "details" is typed each time. */
export const FIELDS = {
  student: { "student name": "name", "student number": "admission number", "date of birth": "date of birth", class: "class", level: "level", session: "session", programme: "programme", award: "award", school: "school name", address: "campus address", date: "date", details: "details typed when issuing" },
  staff: { "staff name": "name", "staff number": "staff number", "job title": "job title", department: "department", "start date": "start date", school: "school name", address: "campus address", date: "date", details: "details typed when issuing" }
};
const KINDS = ["letter", "certificate"], PLACEHOLDER = /\{([^{}\n]{1,40})\}/g;
const key = name => name.trim().toLowerCase().replace(/\s+/g, " ");
/* Wording a school can start from and change. Nothing is added until someone chooses it. */
export const STARTERS = [
  { about: "student", kind: "letter", name: "Confirmation of enrolment", forWhom: "current", title: "Confirmation of enrolment", body: "To whom it may concern,\n\nThis is to confirm that {student name}, admission number {student number}, is a student of {school}, in {class}, for the {session} session.\n\nThis letter was issued at the student's request." },
  { about: "student", kind: "letter", name: "Transfer letter", forWhom: "left", title: "Transfer letter", body: "To whom it may concern,\n\n{student name}, admission number {student number}, was a student of {school}. The last class was {class}, in the {session} session.\n\n{details}" },
  { about: "student", kind: "letter", name: "Letter of good conduct", forWhom: "any", title: "Letter of good conduct", body: "To whom it may concern,\n\nThis letter is about {student name}, admission number {student number}, of {school}.\n\n{details}" },
  { about: "student", kind: "certificate", name: "Certificate of completion", forWhom: "graduated", title: "Certificate of completion", body: "This is to certify that\n\n{student name}\n\ncompleted {class} at {school} in the {session} session." },
  { about: "staff", kind: "letter", name: "Confirmation of employment", forWhom: "current", title: "Confirmation of employment", body: "To whom it may concern,\n\nThis is to confirm that {staff name} works at {school} as {job title}, and started on {start date}." },
  { about: "staff", kind: "letter", name: "Letter of service", forWhom: "left", title: "Letter of service", body: "To whom it may concern,\n\n{staff name} worked at {school} as {job title}, starting on {start date}.\n\n{details}" }
];
const RULES = {
  documents_over: "This document was already withdrawn or replaced. Refresh.", documents_replaces_key: "This document was already replaced. Refresh.",
  document_templates_name: "A template with that name already exists.", documents_template: "Choose one of this school's templates."
};
const long = value => new Date(value + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const paragraphs = (value, max) => clean(value, max).replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const used = words => [...new Set([...words.matchAll(PLACEHOLDER)].map(m => key(m[1])))];

export function createDocuments(kit, { academics, programmes, finance, look, guardians }) {
  const { tenancy, now, newId } = kit;
  const kept = work => guarded(work, { rules: RULES }).catch(error => { if (error instanceof AppError && [RULES.documents_over, RULES.documents_replaces_key].includes(error.message)) error.status = 409; throw error; });
  const ANY = ["documents.issue", "documents.staff", "documents.manage", "finance.view"];
  const inCentre = (user, schoolId, work) => tenancy.may(user.id, schoolId, ANY, work);
  const reason = value => { const why = text(value, 300); if (why.length < 3) throw new AppError(400, "Say why. It's kept with the document."); return why; };

  /* ---------- templates ---------- */

  const TEMPLATES = sql`SELECT t.id, t.about, t.kind, t.name, t.status, t.version, v.for_whom, v.title, v.body, v.signer_name, v.signer_title, v.created_at
    FROM gradepath.document_templates t JOIN gradepath.document_template_versions v ON v.template_id = t.id AND v.version = t.version`;
  const template = t => ({ id: t.id, about: t.about, kind: t.kind, name: t.name, status: t.status, version: t.version, forWhom: t.for_whom, title: t.title, body: t.body, signerName: t.signer_name, signerTitle: t.signer_title, savedAt: num(t.created_at), asksDetails: used(t.title + t.body).includes("details") });

  function wording(input, about) {
    const out = { name: text(input.name, 80), title: text(input.title, 120), body: paragraphs(input.body, 6000), signerName: text(input.signerName, 80), signerTitle: text(input.signerTitle, 80), forWhom: String(input.forWhom || "any") };
    if (out.name.length < 2) throw new AppError(400, "Name the template.");
    if (out.title.length < 2) throw new AppError(400, "Enter the heading printed on the document.");
    if (out.body.length < 10) throw new AppError(400, "Write what the document says.");
    if (!["any", "current", "graduated", "left"].includes(out.forWhom) || (about === "staff" && out.forWhom === "graduated")) throw new AppError(400, "Choose who this is for.");
    const strange = used(out.title + "\n" + out.body).find(name => !Object.hasOwn(FIELDS[about], name));
    if (strange) throw new AppError(400, "GradePath can't fill in {" + strange + "}. Use one of the listed details.");
    if (/[{}]/.test((out.title + out.body).replace(PLACEHOLDER, ""))) throw new AppError(400, "One of the { } brackets isn't closed.");
    return out;
  }

  const saveTemplate = (user, schoolId, id, input = {}) => tenancy.mayWide(user.id, schoolId, "documents.manage", tx => kept(async () => {
    const old = id ? await one(tx, sql`${TEMPLATES} WHERE t.id = ${String(id)} FOR UPDATE OF t`) : null;
    if (id && !old) throw new AppError(404, "Template not found.");
    const about = old?.about ?? String(input.about), kind = old?.kind ?? String(input.kind);
    if (!Object.hasOwn(FIELDS, about) || !KINDS.includes(kind)) throw new AppError(400, "Choose a letter or a certificate, for students or for staff.");
    const w = wording(input, about), templateId = old?.id ?? newId();
    const same = old && w.title === old.title && w.body === old.body && w.signerName === old.signer_name && w.signerTitle === old.signer_title && w.forWhom === old.for_whom, version = same ? old.version : (old?.version ?? 0) + 1;
    if (!old) await tx.execute(sql`INSERT INTO gradepath.document_templates(id, school_id, about, kind, name, created_at) VALUES (${templateId}, ${schoolId}, ${about}, ${kind}, ${w.name}, ${now()})`);
    if (!same) await tx.execute(sql`INSERT INTO gradepath.document_template_versions(template_id, school_id, version, for_whom, title, body, signer_name, signer_title, created_by, created_at)
      VALUES (${templateId}, ${schoolId}, ${version}, ${w.forWhom}, ${w.title}, ${w.body}, ${w.signerName}, ${w.signerTitle}, ${user.id}, ${now()})`);
    if (old) await tx.execute(sql`UPDATE gradepath.document_templates SET name = ${w.name}, version = ${version} WHERE id = ${templateId}`);
    await kit.audit(tx, schoolId, user, "document.template", templateId, { name: w.name, version });
    return template(await one(tx, sql`${TEMPLATES} WHERE t.id = ${templateId}`));
  }));

  const setTemplate = (user, schoolId, id, status) => tenancy.mayWide(user.id, schoolId, "documents.manage", tx => kept(async () => {
    const row = await one(tx, sql`UPDATE gradepath.document_templates SET status = ${status} WHERE id = ${String(id)} RETURNING id, name`);
    if (!row) throw new AppError(404, "Template not found.");
    await kit.audit(tx, schoolId, user, status === "active" ? "document.template_restore" : "document.template_archive", row.id, { name: row.name });
    return { id: row.id, status };
  }));

  const templateHistory = (user, schoolId, id) => tenancy.may(user.id, schoolId, ["documents.manage", "documents.issue", "documents.staff"], async tx => {
    const versions = await rows(tx, sql`SELECT v.*, ${staffName(sql`v.created_by`)} AS who FROM gradepath.document_template_versions v WHERE v.template_id = ${String(id)} ORDER BY v.version DESC LIMIT 100`);
    if (!versions.length) throw new AppError(404, "Template not found.");
    return { versions: versions.map(v => ({ version: v.version, title: v.title, body: v.body, forWhom: v.for_whom, signerName: v.signer_name, signerTitle: v.signer_title, savedAt: num(v.created_at), savedBy: v.who || "Deleted account" })) };
  });

  /* ---------- the people documents are about ---------- */

  async function studentsNamed(tx, ids) {
    const list = await rows(tx, sql`SELECT s.id, s.full_name, s.admission_no, s.date_of_birth::text AS born, s.status, s.user_id, s.campus_id, c.address, e.class_name, e.level, e.session_name, p.name AS programme, p.award, p.level AS programme_level
      FROM gradepath.students s LEFT JOIN gradepath.campuses c ON c.id = s.campus_id
      LEFT JOIN LATERAL (SELECT k.name AS class_name, k.level, a.name AS session_name FROM gradepath.enrolments n JOIN gradepath.classes k ON k.id = n.class_id JOIN gradepath.academic_sessions a ON a.id = n.session_id WHERE n.student_id = s.id ORDER BY a.name DESC LIMIT 1) e ON true
      LEFT JOIN LATERAL (SELECT g.name, g.award, sp.level FROM gradepath.student_programmes sp JOIN gradepath.programmes g ON g.id = sp.programme_id WHERE sp.student_id = s.id AND sp.status <> 'withdrawn' ORDER BY (sp.status = 'active') DESC, sp.started_at DESC LIMIT 1) p ON true
      WHERE s.id IN (${inList(ids)})`), at = await kit.currentTerm(tx);
    return list.map(s => ({ about: "student", id: s.id, name: s.full_name, number: s.admission_no, account: s.user_id, campusId: s.campus_id, state: { active: "current" }[s.status] || s.status,
      values: { "student name": s.full_name, "student number": s.admission_no, "date of birth": s.born && long(s.born), class: s.class_name, level: s.programme_level || (s.level === "OTHER" ? "" : s.level), session: s.session_name || at?.session_name, programme: s.programme, award: s.award, address: s.address } }));
  }
  async function staffNamed(tx, ids) {
    const list = await rows(tx, sql`SELECT m.user_id, max(m.status) FILTER (WHERE m.status = 'active') AS active, p.full_name, p.staff_no, p.job_title, p.employment_status, p.started_on::text AS started, p.campus_id, p.department_id, d.name AS department, c.address
      FROM gradepath.school_memberships m LEFT JOIN gradepath.staff_profiles p ON p.school_id = m.school_id AND p.user_id = m.user_id LEFT JOIN gradepath.departments d ON d.id = p.department_id
      LEFT JOIN gradepath.campuses c ON c.school_id = m.school_id AND (c.id = p.campus_id OR (p.campus_id IS NULL AND c.is_default))
      WHERE m.school_id = gradepath.tenant_school() AND m.role IN ('owner', 'admin', 'teacher') AND m.user_id IN (${inList(ids)}) GROUP BY m.user_id, p.full_name, p.staff_no, p.job_title, p.employment_status, p.started_on, p.campus_id, p.department_id, d.name, c.address`);
    return list.map(s => ({ about: "staff", id: s.user_id, name: s.full_name || "", number: s.staff_no || "", account: s.user_id, campusId: s.campus_id, departmentId: s.department_id, state: !s.active || s.employment_status === "left" ? "left" : "current",
      values: { "staff name": s.full_name, "staff number": s.staff_no, "job title": s.job_title, department: s.department, "start date": s.started && long(s.started), address: s.address } }));
  }

  /* ---------- what goes into each kind ---------- */

  const STATE = { current: { student: "is a student here now", staff: "works here now" }, graduated: { student: "has graduated" }, left: { student: "has left", staff: "has left" } };
  function fill(t, person, school, details) {
    if (t.for_whom !== "any" && t.for_whom !== person.state) throw new AppError(409, t.name + " is only for someone who " + STATE[t.for_whom][person.about] + ". Check " + person.name + "'s record.");
    const values = { ...person.values, school, date: long(lagosDay(now())), details }, words = t.title + "\n" + t.body;
    const missing = used(words).filter(name => !values[name]);
    if (missing.length) throw new AppError(409, missing.includes("details") ? "Type the details this template asks for." : person.name + " has no " + missing.map(name => FIELDS[person.about][name]).join(" or ") + " on record. Add it first.");
    const put = value => value.replace(PLACEHOLDER, (_, name) => values[key(name)]);
    return { title: put(t.title).slice(0, 120), content: { body: put(t.body), details, signer: { name: t.signer_name, title: t.signer_title } } };
  }

  /* Published results only: by term for classes, by course for programmes. A term that can't be read stops the transcript, so none is left out quietly. */
  async function transcriptOf(tx, schoolId, person) {
    const { off } = await one(tx, sql`SELECT gradepath.tenant_modules_off() AS off`), content = {};
    if (!off.includes("programmes")) {
      const r = await programmes.recordFor(tx, person.id);
      if (r.terms.length) content.courses = { programme: r.programme && { name: r.programme.name, award: r.programme.award, level: r.programme.level, completed: r.programme.completed }, terms: r.terms, cgpa: r.cgpa, units: r.units, passedUnits: r.passedUnits, scale: r.scale, award: r.programme?.completed ? r.award : null };
    }
    const terms = await rows(tx, sql`SELECT t.id FROM gradepath.result_locks l JOIN gradepath.terms t ON t.id = l.term_id JOIN gradepath.academic_sessions s ON s.id = t.session_id
      JOIN gradepath.enrolments e ON e.session_id = t.session_id AND e.class_id = l.class_id AND e.student_id = ${person.id} WHERE l.status = 'published' ORDER BY s.name, t.number`), classes = [];
    for (const t of terms) {
      const card = await academics.publishedCardIn(tx, schoolId, person.id, t.id);
      if (card?.subjects.length) classes.push({ term: card.term.name, className: card.class.name, average: card.overall.average, subjects: card.subjects.map(s => ({ name: s.name, total: s.total, grade: s.grade, remark: s.remark })) });
      if (card) content.grades = card.bands.map(b => ({ grade: b.grade, from: b.minScore }));
    }
    if (classes.length) content.classes = classes; else delete content.grades;
    if (!content.courses && !content.classes) throw new AppError(409, person.name + " has no published results yet.");
    return { title: "Academic transcript", content };
  }

  async function statementOf(tx, access, person) {
    const MOST = 300, { invoices, balance } = await finance.forStudent(tx, person.id, { most: MOST });
    if (invoices.length === MOST) throw new AppError(409, "This student has too many invoices for one statement.");
    if (!invoices.length) throw new AppError(409, person.name + " has no invoices yet.");
    const mine = access.campuses("finance.view"), places = mine === null ? [] : await rows(tx, sql`SELECT name FROM gradepath.campuses WHERE id IN (${inList(mine)}) ORDER BY name`);
    return { title: "Statement of account", content: { balance, billed: invoices.reduce((n, i) => n + i.total, 0), only: places.map(p => p.name),  // someone who sees one campus's bills can't speak for the others
      invoices: invoices.toReversed().map(i => ({ number: i.number, term: i.term, day: lagosDay(i.issuedAt), total: i.total, paid: i.paid, balance: i.balance, lines: i.lines.map(l => ({ name: l.name, amount: l.amount })), payments: i.payments.map(p => ({ receipt: p.receipt, day: p.paidOn, amount: p.amount, method: p.method })) })) } };
  }

  /* ---------- issuing ---------- */

  const VIEW = sql`SELECT d.id, d.number, d.version, d.kind, d.about, d.student_id, d.user_id, d.recipient, d.title, d.template_id, d.template_version, d.status, d.shared, d.issued_at, d.ended_at, d.ended_reason, ${staffName(sql`d.issued_by`)} AS issuer, ${staffName(sql`d.ended_by`)} AS ender`;
  const summary = d => ({ id: d.id, number: d.number + (d.version > 1 ? " v" + d.version : ""), version: d.version, kind: d.kind, about: d.about, personId: d.student_id || d.user_id, recipient: d.recipient, title: d.title, status: d.status, shared: d.shared,
    issuedAt: num(d.issued_at), issuedBy: d.issuer || "Deleted account", endedAt: num(d.ended_at), endedBy: d.ended_at ? d.ender || "Deleted account" : "", endedReason: d.ended_reason });

  /* Everyone must be allowed before anything is written, so a batch is issued whole or not at all. */
  function mayIssue(user, access, kind, person, action = "issue a document about") {
    if (person.account === user.id) throw new AppError(403, "You can't " + action + " yourself. Someone else has to.");
    if (person.about === "staff") { access.needAt("documents.staff", person.campusId, person.departmentId); access.needAt("staff.view", person.campusId, person.departmentId); }
    else if (kind === "statement") access.needAt("finance.invoice", person.campusId);
    else { access.needAt("documents.issue", person.campusId); if (kind === "transcript") access.needAt("results.view", person.campusId); }
  }

  async function build(tx, schoolId, access, { kind, template: t, person, details }) {
    if (!person.name) throw new AppError(409, "Add this person's full name to their staff record first.");
    const school = (await one(tx, sql`SELECT name FROM gradepath.schools WHERE id = ${schoolId}`)).name;
    const made = kind === "transcript" ? await transcriptOf(tx, schoolId, person) : kind === "statement" ? await statementOf(tx, access, person) : fill(t, person, school, details);
    return { ...made, content: { ...made.content, school: { name: school, address: person.values.address || "" }, to: { name: person.name, number: person.number, ...(["transcript", "statement"].includes(kind) ? { born: person.values["date of birth"] || "", className: person.values.class || "" } : {}) } } };
  }

  async function write(tx, schoolId, user, { kind, person, made, template: t, shared, old }) {
    const id = newId(), number = old?.number ?? "DOC-" + lagosDay(now()).slice(0, 4) + "-" + String(await kit.nextNumber(tx, schoolId, "document")).padStart(5, "0"), at = now();
    await tx.execute(sql`INSERT INTO gradepath.documents(id, school_id, number, version, kind, about, student_id, user_id, recipient, title, template_id, template_version, content, shared, replaces, issued_by, issued_at)
      VALUES (${id}, ${schoolId}, ${number}, ${old ? old.version + 1 : 1}, ${kind}, ${person.about}, ${person.about === "student" ? person.id : null}, ${person.about === "staff" ? person.id : null}, ${person.name}, ${made.title}, ${t?.id ?? null}, ${t?.version ?? null}, ${JSON.stringify(made.content)}::jsonb, ${shared}, ${old?.id ?? null}, ${user.id}, ${at})`);
    await kit.audit(tx, schoolId, user, old ? "document.replace" : "document.issue", person.id, { number, kind, title: made.title, shared });
    return { id, number: number + (old ? " v" + (old.version + 1) : "") };
  }
  /* Emails that wait for a parent go out once the work is saved. */
  const posted = async result => { await guardians.deliverPending({ limit: 100 }); return result; };
  /* The student and, where the school uses the Parent Portal, their parents. */
  async function tell(tx, schoolId, kind, person, made, id) {
    if (person.about !== "student") return;
    const note = { kind: kind === "statement" ? "fees" : "academic", title: made.title + " is ready" };
    await kit.notifyStudents(tx, schoolId, [person.id], { ...note, body: "Open My school, then Documents, to read or print it.", ref: "document:" + id });
    if ((await one(tx, sql`SELECT NOT 'parents' = ANY (gradepath.tenant_modules_off()) AS on`)).on)
      await guardians.notifyGuardiansOf(tx, schoolId, [person.id], { kind: note.kind, title: child => note.title + " for " + child.full_name, body: () => "Open Parents, choose your child, then Documents, to read or print it.", ref: () => "document:" + id });
  }

  async function issue(user, schoolId, input = {}) {
    const kind = String(input.kind || ""), details = paragraphs(input.details, 1500), ids = [...new Set((Array.isArray(input.personIds) ? input.personIds : []).map(String))], shared = input.shared === true, official = ["transcript", "statement"].includes(kind);
    if (!official && !KINDS.includes(kind)) throw new AppError(400, "Choose what to issue.");
    if (!ids.length) throw new AppError(400, "Choose who it's for.");
    if (ids.length > (official ? 1 : 200)) throw new AppError(400, official ? "Issue one of these at a time." : "Issue up to 200 at a time.");
    return inCentre(user, schoolId, (tx, _roles, access) => kept(async () => {
      const t = official ? null : await one(tx, sql`${TEMPLATES} WHERE t.id = ${clean(input.templateId, 64)} AND t.kind = ${kind} AND t.status = 'active'`);
      if (!official && !t) throw new AppError(404, "Choose a template.");
      const found = await (t?.about === "staff" ? staffNamed : studentsNamed)(tx, ids), people = ids.map(id => found.find(p => p.id === id));
      if (people.includes(undefined)) throw new AppError(404, "One of those people isn't on this school's records.");
      for (const person of people) mayIssue(user, access, kind, person);
      const made = [];
      for (const person of people) made.push(await build(tx, schoolId, access, { kind, template: t, person, details }));
      if (input.preview === true) return { preview: { kind, title: made[0].title, content: made[0].content, recipient: people[0].name, number: "", status: "preview" }, count: made.length, look: await brand(tx, schoolId) };
      const issued = [];
      for (const [i, person] of people.entries()) {
        const doc = await write(tx, schoolId, user, { kind, person, made: made[i], template: t, shared });
        if (shared) await tell(tx, schoolId, kind, person, made[i], doc.id);
        issued.push(doc);
      }
      return { issued };
    })).then(posted);
  }

  /* One document this person may change, with who it's about. */
  async function mine(tx, user, access, id, action) {
    const d = await one(tx, sql`SELECT * FROM gradepath.documents WHERE id = ${String(id)}`);
    if (!d) throw new AppError(404, "Document not found.");
    const [person] = d.student_id ? await studentsNamed(tx, [d.student_id]) : d.user_id ? await staffNamed(tx, [d.user_id]) : [];
    if (!person) throw new AppError(409, "This person's account was deleted, so the document stays as it is.");
    mayIssue(user, access, d.kind, person, action);
    if (d.status !== "issued") throw new AppError(409, RULES.documents_over);
    return { d, person };
  }
  const end = async (tx, user, d, status, why) => { if (!await one(tx, sql`UPDATE gradepath.documents SET status = ${status}, ended_by = ${user.id}, ended_at = ${now()}, ended_reason = ${why} WHERE id = ${d.id} AND status = 'issued' RETURNING id`)) throw new AppError(409, RULES.documents_over); };

  const withdraw = (user, schoolId, id, input = {}) => { const why = reason(input.reason); return inCentre(user, schoolId, (tx, _roles, access) => kept(async () => {
    const { d, person } = await mine(tx, user, access, id, "withdraw a document about");
    await end(tx, user, d, "withdrawn", why);
    await kit.audit(tx, schoolId, user, "document.withdraw", person.id, { number: d.number, title: d.title });
    return { id: d.id, status: "withdrawn" };
  })); };

  /* The next version, from today's records and the template's current wording. It keeps the number, and the old one stays on file. */
  const replace = (user, schoolId, id, input = {}) => { const why = reason(input.reason); return inCentre(user, schoolId, (tx, _roles, access) => kept(async () => {
    const { d, person } = await mine(tx, user, access, id, "replace a document about"), t = d.template_id ? await one(tx, sql`${TEMPLATES} WHERE t.id = ${d.template_id}`) : null;
    const made = await build(tx, schoolId, access, { kind: d.kind, template: t, person, details: input.details === undefined ? d.content.details || "" : paragraphs(input.details, 1500) });
    await end(tx, user, d, "replaced", why);
    const doc = await write(tx, schoolId, user, { kind: d.kind, person, made, template: t, shared: d.shared, old: d });
    if (d.shared) await tell(tx, schoolId, d.kind, person, made, doc.id);
    return doc;
  })).then(posted); };

  const share = (user, schoolId, id, input = {}) => inCentre(user, schoolId, (tx, _roles, access) => kept(async () => {
    if (typeof input.shared !== "boolean") throw new AppError(400, "Choose whether they can open it.");
    const { d, person } = await mine(tx, user, access, id, "share a document about");
    await tx.execute(sql`UPDATE gradepath.documents SET shared = ${input.shared} WHERE id = ${d.id}`);
    if (input.shared && !d.shared) await tell(tx, schoolId, d.kind, person, d, d.id);
    await kit.audit(tx, schoolId, user, input.shared ? "document.share" : "document.unshare", person.id, { number: d.number, title: d.title });
    return { id: d.id, shared: input.shared };
  })).then(posted);

  /* ---------- reading ---------- */

  const brand = (tx, schoolId) => look.brandOf(tx, schoolId);

  // Row security leaves only what this person may see. Naming the kinds keeps out what they see only as a parent or about themselves.
  async function listed(tx, schoolId, access, where, limit, offset = 0) {
    const seen = [access.can("documents.issue") && sql`(d.about = 'student' AND d.kind IN ('letter', 'certificate'))`, access.can("documents.issue") && access.can("results.view") && sql`d.kind = 'transcript'`,
      access.can("finance.view") && sql`d.kind = 'statement'`, access.can("documents.staff") && access.can("staff.view") && sql`d.about = 'staff'`].filter(Boolean);
    return seen.length ? rows(tx, sql`${VIEW} FROM gradepath.documents d WHERE d.school_id = ${schoolId} AND (${sql.join(seen, sql` OR `)}) ${where} ORDER BY d.issued_at DESC, d.id DESC LIMIT ${limit} OFFSET ${offset}`) : [];
  }
  /* For the school's search: every word must be in the name, the number or the title. */
  const find = async (tx, schoolId, access, { words, limit }) => (await listed(tx, schoolId, access, sql.join(words.map(w => { const like = "%" + w.replace(/[\\%_]/g, "\\$&") + "%"; return sql`AND (d.recipient ILIKE ${like} OR d.number ILIKE ${like} OR d.title ILIKE ${like})`; }), sql` `), limit)).map(summary);

  const overview = (user, schoolId, q = {}) => inCentre(user, schoolId, async (tx, _roles, access) => {
    const { limit, offset } = page(q), like = "%" + text(q.q, 60).replace(/[\\%_]/g, "\\$&") + "%", kind = [...KINDS, "transcript", "statement"].includes(q.kind) ? q.kind : "", person = clean(q.personId, 64);
    const list = await listed(tx, schoolId, access, sql`${kind ? sql`AND d.kind = ${kind}` : sql``} ${person ? sql`AND (d.student_id = ${person} OR d.user_id = ${person})` : sql``} ${like.length > 2 ? sql`AND (d.recipient ILIKE ${like} OR d.number ILIKE ${like} OR d.title ILIKE ${like})` : sql``}`, limit + 1, offset);
    const templates = access.can("documents.issue", "documents.staff", "documents.manage") ? await rows(tx, sql`${TEMPLATES} ORDER BY t.about DESC, t.kind DESC, lower(t.name)`) : [];
    return {
      documents: list.slice(0, limit).map(summary), next: list.length > limit ? offset + limit : null,
      templates: templates.map(template), starters: STARTERS.filter(s => !templates.some(t => t.about === s.about && t.status === "active" && t.name.toLowerCase() === s.name.toLowerCase())), fields: Object.fromEntries(Object.entries(FIELDS).map(([about, list]) => [about, Object.keys(list)])),
      can: { students: access.can("documents.issue"), staff: access.can("documents.staff") && access.can("staff.view"), transcripts: access.can("documents.issue") && access.can("results.view"), statements: access.can("finance.invoice"), manage: access.wide("documents.manage") }
    };
  });

  /* Who can be chosen, with nothing about them but what tells two people apart. */
  const people = (user, schoolId, q = {}) => inCentre(user, schoolId, async (tx, _roles, access) => {
    if (q.about === "staff") {
      access.need("documents.staff"); access.need("staff.view");
      const list = await rows(tx, sql`SELECT DISTINCT m.user_id AS id, ${staffName(sql`m.user_id`)} AS name, p.job_title, p.employment_status, p.campus_id, p.department_id FROM gradepath.school_memberships m LEFT JOIN gradepath.staff_profiles p ON p.school_id = m.school_id AND p.user_id = m.user_id
        WHERE m.school_id = ${schoolId} AND m.role IN ('owner', 'admin', 'teacher') AND m.user_id <> ${user.id} ORDER BY name LIMIT 2000`);
      return { people: list.filter(p => access.covers("documents.staff", p.campus_id, p.department_id) && access.covers("staff.view", p.campus_id, p.department_id)).map(p => ({ id: p.id, name: p.name, about: [p.job_title, p.employment_status === "left" && "left"].filter(Boolean).join(", ") })) };
    }
    const mine = access.campuses("documents.issue", "finance.invoice");
    if (mine !== null && !mine.length) throw new AppError(403, "Your role here doesn't include this.");
    const status = ["graduated", "left"].includes(q.status) ? q.status : "active", like = "%" + text(q.q, 60).replace(/[\\%_]/g, "\\$&") + "%", classId = clean(q.classId, 64);
    const list = await rows(tx, sql`SELECT s.id, s.full_name, s.admission_no, e.name AS class_name FROM gradepath.students s
      LEFT JOIN LATERAL (SELECT k.id, k.name FROM gradepath.enrolments n JOIN gradepath.classes k ON k.id = n.class_id JOIN gradepath.academic_sessions a ON a.id = n.session_id WHERE n.student_id = s.id ORDER BY a.name DESC LIMIT 1) e ON true
      WHERE s.status = ${status} AND ${kit.atCampus(sql`s.campus_id`, mine)} ${classId ? sql`AND e.id = ${classId}` : sql``} ${like.length > 2 ? sql`AND (s.full_name ILIKE ${like} OR s.admission_no ILIKE ${like})` : sql``} ORDER BY s.full_name LIMIT 201`);
    return { people: list.slice(0, 200).map(s => ({ id: s.id, name: s.full_name, about: [s.admission_no, s.class_name].filter(Boolean).join(", ") })), more: list.length > 200 };
  });

  const full = (d, look) => ({ ...summary(d), content: d.content, look });
  const get = (user, schoolId, id) => inCentre(user, schoolId, async (tx, _roles, access) => {
    const d = await one(tx, sql`${VIEW}, d.content, gradepath.may_document(d.kind, d.student_id, d.user_id, true) AS writes FROM gradepath.documents d WHERE d.id = ${String(id)} AND gradepath.may_document(d.kind, d.student_id, d.user_id, false)`);
    if (!d) throw new AppError(404, "Document not found.");
    const versions = await rows(tx, sql`${VIEW} FROM gradepath.documents d WHERE d.school_id = ${schoolId} AND d.number = ${d.number} ORDER BY d.version DESC`);
    if (d.student_id) await kit.audit(tx, schoolId, user, "document.view", d.student_id, { number: d.number });
    const own = d.student_id ? (await one(tx, sql`SELECT user_id FROM gradepath.students WHERE id = ${d.student_id}`))?.user_id : d.user_id;
    return { ...full(d, await brand(tx, schoolId)), versions: versions.map(summary), canChange: d.status === "issued" && d.writes && own !== user.id && Boolean(d.student_id || d.user_id), asksDetails: Boolean(d.content.details) };
  });

  /* What the school shared with the person it's about: a student and their guardians, or a member of staff. Reasons and issuers stay with the school. */
  const forPerson = d => ({ id: d.id, number: d.number + (d.version > 1 ? " v" + d.version : ""), kind: d.kind, title: d.title, issuedAt: num(d.issued_at) });
  async function shared(tx, schoolId, who, id) {
    const mineOnly = who.studentId ? sql`d.student_id = ${who.studentId}` : sql`d.user_id = ${who.userId} AND d.about = 'staff'`, where = sql`FROM gradepath.documents d WHERE d.school_id = ${schoolId} AND ${mineOnly} AND d.shared AND d.status = 'issued'`;
    if (!id) return { documents: (await rows(tx, sql`SELECT d.id, d.number, d.version, d.kind, d.title, d.issued_at ${where} ORDER BY d.issued_at DESC, d.id DESC LIMIT 200`)).map(forPerson) };
    const d = await one(tx, sql`SELECT d.id, d.number, d.version, d.kind, d.title, d.issued_at, d.recipient, d.content ${where} AND d.id = ${String(id)}`);
    if (!d) throw new AppError(404, "Document not found.");
    const { details, ...content } = d.content;
    return { ...forPerson(d), recipient: d.recipient, status: "issued", content, look: await brand(tx, schoolId) };
  }
  const own = (user, schoolId, id) => tenancy.inSchool(user.id, schoolId, STAFF, tx => shared(tx, schoolId, { userId: user.id }, id));

  return { overview, find, people, get, issue, withdraw, replace, share, saveTemplate, setTemplate, templateHistory, shared, own };
}
