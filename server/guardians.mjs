// Phase 6: parents and guardians.
//
// School side (inside the school's Postgres context): admins record guardians, link them to students, issue one-time
// invite codes, suspend guardians and revoke links; admins and form teachers post announcements and send notices.
//
// Guardian side: a signed-in user with the invited email (verified, where email is set up) redeems the code and gives
// explicit consent per child. Only active links of active guardians in active schools reach any student data, and only
// the minimum: profile basics, current class, published report cards (so CA marks, comments and attendance only once the
// school publishes), School Box exam scores and announcements. Every view is written to guardian_access_log.
//
// Knowing an admission number gives nothing: every lookup starts from the signed-in user's own consented links.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";

export const CONSENT_VERSION = "2026-12-v1";
export const CONSENT_TEXT = "I am this child's parent or guardian. I agree that the school shares their results, report cards, " +
  "attendance and school announcements with me on GradePath, and that GradePath records when I view them. I can withdraw this at any time.";
const RELATIONSHIPS = ["mother", "father", "guardian", "other"];
const INVITE_DAYS = 14;
const EMAIL = /^[^\s@<>]{1,64}@[^\s@<>]{1,120}\.[a-z]{2,}$/i;
const hash = token => createHash("sha256").update(token).digest("hex");
const rows = async (tx, query) => (await tx.execute(query)).rows;
const one = async (tx, query) => (await tx.execute(query)).rows[0] || null;
const STAFF = ["owner", "admin", "teacher"];
const STAFF_EMAIL = { approval: "Something is waiting for your decision", decision: "There is an answer to something you asked for", message: "A parent sent you a message" };
const firstName = name => String(name || "").split(/\s+/)[0] || "Your child";

export function createGuardians(tenancy, academics, {
  channels = {}, publicOrigin = "", requireVerifiedEmail = false, now = () => Date.now(), newId = () => randomUUID()
} = {}) {
  /* ---------- shared ---------- */

  /* 20 characters from 31 unambiguous ones (no 0/O, 1/I/L): about 99 bits, shown as 4 groups of 5. Stored only as a hash. */
  const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const newToken = () => {
    const chars = [];
    while (chars.length < 20) for (const byte of randomBytes(32)) if (byte < 248 && chars.length < 20) chars.push(ALPHABET[byte % 31]);
    return chars.join("").match(/.{5}/g).join("-");
  };

  async function log(tx, { schoolId, guardianId, userId, studentId = null, action, detail = "" }) {
    await tx.execute(sql`INSERT INTO gradepath.guardian_access_log(id, school_id, guardian_id, user_id, student_id, action, detail, at)
      VALUES (${newId()}, ${schoolId}, ${guardianId}, ${userId}, ${studentId}, ${action}, ${String(detail).slice(0, 200)}, ${now()})`);
  }

  async function issueInvite(tx, schoolId, guardianId, actorId) {
    await tx.execute(sql`UPDATE gradepath.guardian_invites SET revoked_at = ${now()} WHERE guardian_id = ${guardianId} AND accepted_at IS NULL AND revoked_at IS NULL`);
    const token = newToken();
    const expiresAt = now() + INVITE_DAYS * 86_400_000;
    await tx.execute(sql`INSERT INTO gradepath.guardian_invites(id, school_id, guardian_id, token_hash, expires_at, created_by, created_at)
      VALUES (${newId()}, ${schoolId}, ${guardianId}, ${hash(token)}, ${expiresAt}, ${actorId}, ${now()})`);
    return { token, expiresAt };
  }

  async function studentInSchool(tx, studentId) {
    const student = await one(tx, sql`SELECT id, full_name, status, campus_id FROM gradepath.students WHERE id = ${String(studentId || "")}`);
    if (!student) throw new AppError(404, "Student not found.");
    return student;
  }

  /* Creates notifications for the active, signed-up guardians of these students: { created, emailIds }. */
  async function notifyGuardiansOf(tx, schoolId, studentIds, { kind, title, body, ref }) {
    if (!studentIds.length) return { created: 0, emailIds: [] };
    const targets = await rows(tx, sql`SELECT DISTINCT g.user_id, g.email_notices, l.student_id, s.full_name FROM gradepath.guardian_links l
      JOIN gradepath.guardians g ON g.id = l.guardian_id JOIN gradepath.students s ON s.id = l.student_id
      WHERE l.status = 'active' AND g.status = 'active' AND g.user_id IS NOT NULL
        AND l.student_id IN (${sql.join(studentIds.map(id => sql`${id}`), sql`, `)})`);
    const ids = [];
    let created = 0;
    for (const target of targets) {
      const id = newId();
      const emailStatus = target.email_notices && channels.email?.enabled ? "pending" : "off";
      const inserted = await rows(tx, sql`INSERT INTO gradepath.notifications(id, school_id, user_id, kind, title, body, student_id, ref, created_at, email_status)
        VALUES (${id}, ${schoolId}, ${target.user_id}, ${kind}, ${title(target).slice(0, 160)}, ${String(body(target)).slice(0, 2000)}, ${target.student_id},
          ${ref ? ref(target) : ""}, ${now()}, ${emailStatus})
        ON CONFLICT (user_id, kind, ref) WHERE ref <> '' DO NOTHING RETURNING id`);
      created += inserted.length;
      if (inserted.length && emailStatus === "pending") ids.push(id);
    }
    return { created, emailIds: ids };
  }

  /* Emails waiting notifications (oldest first, at most `limit`). The email says something is ready, never the marks. */
  async function deliverPending({ limit = 100 } = {}) {
    if (!channels.email?.enabled) return { sent: 0, failed: 0 };
    // Staff get an email only for the kinds they asked for, and only while they work there.
    await tenancy.withContext({ platform: true }, tx => tx.execute(sql`UPDATE gradepath.notifications n SET email_status = 'off' WHERE n.email_status = 'pending' AND n.ref LIKE 'staff:%'
      AND NOT EXISTS (SELECT 1 FROM gradepath.staff_choices c JOIN gradepath.school_memberships m ON m.school_id = c.school_id AND m.user_id = c.user_id AND m.status = 'active' AND m.role IN ('owner', 'admin', 'teacher')
        WHERE c.school_id = n.school_id AND c.user_id = n.user_id AND n.kind = ANY (c.emails))`));
    const waiting = await tenancy.withContext({ platform: true }, tx => rows(tx, sql`SELECT n.id, n.title, n.kind, n.ref LIKE 'staff:%' AS staff, u.email, sc.name AS school_name
      FROM gradepath.notifications n JOIN gradepath.users u ON u.id = n.user_id JOIN gradepath.schools sc ON sc.id = n.school_id
      WHERE n.email_status = 'pending' AND n.email_attempts < 3 ORDER BY n.created_at LIMIT ${Math.min(500, Math.max(1, limit))}`));
    let sent = 0, failed = 0;
    for (const item of waiting) {
      const site = publicOrigin || "https://gradepath-theta.vercel.app";
      // A staff email never names the person, the amount or the reason: those stay behind the sign-in.
      const ok = await channels.email.send(item.staff ? {
        to: item.email, subject: STAFF_EMAIL[item.kind] + " at " + item.school_name,
        text: STAFF_EMAIL[item.kind] + " at " + item.school_name + ". Sign in to School Box to see it: " + site + "/school#notices\n\nYou asked for these emails. You can turn them off on the Notifications page."
      } : {
        to: item.email, subject: item.title,
        text: item.title + "\n\n" + (item.kind === "announcement" ? "A new announcement from " : "An update from ") + item.school_name
          + ". Sign in to GradePath to see it: " + (publicOrigin || "https://gradepath-theta.vercel.app") + "/#parents\n\n"
          + "You get these emails because you're linked to a student at " + item.school_name + ". You can turn them off on the Parents page."
      }).catch(() => false);
      await tenancy.withContext({ platform: true }, tx => tx.execute(sql`UPDATE gradepath.notifications
        SET email_attempts = email_attempts + 1, email_status = CASE WHEN ${ok} THEN 'sent' WHEN email_attempts + 1 >= 3 THEN 'failed' ELSE 'pending' END
        WHERE id = ${item.id}`));
      if (ok) sent++; else failed++;
    }
    return { sent, failed };
  }

  /* ---------- school side ---------- */

  /* Someone who looks after one campus can act on a guardian only if all of that guardian's children are there. */
  async function needGuardian(tx, access, guardianId) {
    const campuses = access.campuses("guardians.manage");
    if (campuses === null) return;
    const children = await rows(tx, sql`SELECT s.campus_id FROM gradepath.guardian_links l LEFT JOIN gradepath.students s ON s.id = l.student_id WHERE l.guardian_id = ${guardianId} AND l.status <> 'revoked'`);
    if (!children.length || children.some(c => !campuses.includes(c.campus_id))) throw new AppError(403, "This guardian also has a child at another campus. Ask someone who manages the whole school.");
  }

  async function listGuardians(user, schoolId) {
    return tenancy.may(user.id, schoolId, "guardians.manage", async (tx, roles, access) => {
      const guardians = await rows(tx, sql`SELECT id, user_id, full_name, email, phone, status, created_at FROM gradepath.guardians ORDER BY full_name`);
      const links = await rows(tx, sql`SELECT l.guardian_id, l.student_id, l.relationship, l.status, l.consent_at, l.revoked_at, l.revoke_reason, s.full_name, s.admission_no, s.campus_id
        FROM gradepath.guardian_links l JOIN gradepath.students s ON s.id = l.student_id ORDER BY s.full_name`);
      const invites = await rows(tx, sql`SELECT guardian_id, max(expires_at) AS expires_at FROM gradepath.guardian_invites
        WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ${now()} GROUP BY guardian_id`);
      const campuses = access.campuses("guardians.manage");
      return guardians.filter(g => campuses === null || links.some(l => l.guardian_id === g.id && campuses.includes(l.campus_id))).map(g => ({
        id: g.id, fullName: g.full_name, email: g.email, phone: g.phone, status: g.status, signedUp: Boolean(g.user_id),
        inviteExpiresAt: Number(invites.find(i => i.guardian_id === g.id)?.expires_at) || null,
        children: links.filter(l => l.guardian_id === g.id).map(l => ({
          studentId: l.student_id, fullName: l.full_name, admissionNo: l.admission_no, relationship: l.relationship, status: l.status,
          consentAt: l.consent_at ? Number(l.consent_at) : null, revokedAt: l.revoked_at ? Number(l.revoked_at) : null, revokeReason: l.revoke_reason
        }))
      }));
    });
  }

  /* Records a guardian (or finds them by email) and links children. Returns a one-time invite code unless they have
     already signed up, in which case the new links wait for their consent on the Parents page. */
  async function addGuardian(user, schoolId, input = {}) {
    const fullName = clean(input.fullName, 80).replace(/\s+/g, " ");
    const email = clean(input.email, 120).toLowerCase();
    const phone = clean(input.phone, 20);
    const children = (Array.isArray(input.children) ? input.children : []).slice(0, 20);
    if (fullName.length < 2) throw new AppError(400, "Enter the guardian's full name.");
    if (!EMAIL.test(email)) throw new AppError(400, "Enter the guardian's email address. They sign in to GradePath with it.");
    if (!/^[0-9+ ]{0,20}$/.test(phone)) throw new AppError(400, "Phone numbers use digits, spaces and +.");
    if (!children.length) throw new AppError(400, "Choose at least one child for this guardian.");
    for (const child of children) if (!RELATIONSHIPS.includes(child?.relationship)) throw new AppError(400, "Choose how they're related to each child.");
    return tenancy.may(user.id, schoolId, "guardians.manage", async (tx, roles, access) => {
      let guardian = await one(tx, sql`SELECT id, user_id, status FROM gradepath.guardians WHERE email = ${email}`);
      const at = now();
      if (!guardian) {
        guardian = { id: newId(), user_id: null, status: "invited" };
        await tx.execute(sql`INSERT INTO gradepath.guardians(id, school_id, full_name, email, phone, created_by, created_at, updated_at)
          VALUES (${guardian.id}, ${schoolId}, ${fullName}, ${email}, ${phone}, ${user.id}, ${at}, ${at})`);
      } else if (guardian.status === "suspended") {
        throw new AppError(409, "This guardian is suspended. Reactivate them first.");
      }
      for (const child of children) {
        const student = await studentInSchool(tx, child.studentId);
        access.needAt("guardians.manage", student.campus_id);
        if (student.status !== "active") throw new AppError(400, student.full_name + " is no longer an active student.");
        await tx.execute(sql`INSERT INTO gradepath.guardian_links(school_id, guardian_id, student_id, relationship, created_by, created_at)
          VALUES (${schoolId}, ${guardian.id}, ${student.id}, ${child.relationship}, ${user.id}, ${at})
          ON CONFLICT (guardian_id, student_id) DO UPDATE SET relationship = EXCLUDED.relationship, status = 'pending', consent_at = NULL,
            consent_by = NULL, consent_version = '', revoked_at = NULL, revoked_by = NULL, revoke_reason = ''
          WHERE gradepath.guardian_links.status = 'revoked'`);
      }
      const invite = guardian.user_id ? null : await issueInvite(tx, schoolId, guardian.id, user.id);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "guardian.add", target: guardian.id, detail: { children: children.length } });
      return { guardian: { id: guardian.id, fullName, email, signedUp: Boolean(guardian.user_id) }, ...(invite || {}) };
    });
  }

  /* Registration of an approved application (server/admissions.mjs), inside that transaction. The link stays pending until
     the guardian signs in and consents. A code is returned only for someone who hasn't signed up yet. */
  async function linkFromApplication(tx, schoolId, actorId, { fullName, email, phone, relationship, studentId }) {
    let guardian = await one(tx, sql`SELECT id, user_id, status FROM gradepath.guardians WHERE school_id = ${schoolId} AND email = ${email}`);
    if (!guardian) {
      guardian = { id: newId(), user_id: null, status: "invited" };
      await tx.execute(sql`INSERT INTO gradepath.guardians(id, school_id, full_name, email, phone, created_by, created_at, updated_at)
        VALUES (${guardian.id}, ${schoolId}, ${fullName}, ${email}, ${phone}, ${actorId}, ${now()}, ${now()})`);
    }
    await tx.execute(sql`INSERT INTO gradepath.guardian_links(school_id, guardian_id, student_id, relationship, created_by, created_at)
      VALUES (${schoolId}, ${guardian.id}, ${studentId}, ${relationship}, ${actorId}, ${now()}) ON CONFLICT DO NOTHING`);
    return { email, invite: guardian.user_id ? null : await issueInvite(tx, schoolId, guardian.id, actorId) };
  }

  async function reinvite(user, schoolId, guardianId) {
    return tenancy.may(user.id, schoolId, "guardians.manage", async (tx, roles, access) => {
      const guardian = await one(tx, sql`SELECT id, user_id, status FROM gradepath.guardians WHERE id = ${String(guardianId)}`);
      if (!guardian) throw new AppError(404, "Guardian not found.");
      await needGuardian(tx, access, guardian.id);
      if (guardian.user_id) throw new AppError(409, "This guardian has already joined. New children wait for their consent on the Parents page.");
      if (guardian.status === "suspended") throw new AppError(409, "This guardian is suspended.");
      const invite = await issueInvite(tx, schoolId, guardian.id, user.id);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "guardian.invite", target: guardian.id });
      return invite;
    });
  }

  async function setGuardianStatus(user, schoolId, guardianId, status) {
    return tenancy.may(user.id, schoolId, "guardians.manage", async (tx, roles, access) => {
      const guardian = await one(tx, sql`SELECT id, user_id, status FROM gradepath.guardians WHERE id = ${String(guardianId)}`);
      if (!guardian) throw new AppError(404, "Guardian not found.");
      await needGuardian(tx, access, guardian.id);
      const next = status === "suspended" ? "suspended" : guardian.user_id ? "active" : "invited";
      await tx.execute(sql`UPDATE gradepath.guardians SET status = ${next}, updated_at = ${now()} WHERE id = ${guardian.id}`);
      if (next === "suspended") await tx.execute(sql`UPDATE gradepath.guardian_invites SET revoked_at = ${now()} WHERE guardian_id = ${guardian.id} AND accepted_at IS NULL AND revoked_at IS NULL`);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: next === "suspended" ? "guardian.suspend" : "guardian.reactivate", target: guardian.id });
      return { id: guardian.id, status: next };
    });
  }

  async function revokeLink(user, schoolId, input = {}) {
    const reason = clean(input.reason, 200);
    return tenancy.may(user.id, schoolId, "guardians.manage", async (tx, roles, access) => {
      access.needAt("guardians.manage", (await studentInSchool(tx, input.studentId)).campus_id);
      const [row] = await rows(tx, sql`UPDATE gradepath.guardian_links SET status = 'revoked', revoked_at = ${now()}, revoked_by = ${user.id}, revoke_reason = ${reason}
        WHERE guardian_id = ${String(input.guardianId || "")} AND student_id = ${String(input.studentId || "")} AND status <> 'revoked' RETURNING guardian_id`);
      if (!row) throw new AppError(404, "That link isn't active.");
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "guardian.unlink", target: row.guardian_id, detail: { studentId: input.studentId, reason } });
      return { revoked: true };
    });
  }

  async function accessLog(user, schoolId, { guardianId = "" } = {}) {
    return tenancy.may(user.id, schoolId, "guardians.manage", async (tx, roles, access) => (await rows(tx, sql`SELECT a.action, a.detail, a.at, g.full_name AS guardian, s.full_name AS student
      FROM gradepath.guardian_access_log a JOIN gradepath.guardians g ON g.id = a.guardian_id LEFT JOIN gradepath.students s ON s.id = a.student_id
      WHERE (${guardianId} = '' OR a.guardian_id = ${guardianId}) AND (${access.wide("guardians.manage")} OR s.id IS NOT NULL) ORDER BY a.at DESC LIMIT 200`))
      .map(r => ({ action: r.action, detail: r.detail, at: Number(r.at), guardian: r.guardian, student: r.student })));
  }

  /* Admins post to the whole school or one class; a form teacher only to their own class. */
  async function postAnnouncement(user, schoolId, input = {}) {
    const title = clean(input.title, 120), body = clean(input.body, 2000), classId = clean(input.classId, 64) || null;
    if (title.length < 2 || body.length < 2) throw new AppError(400, "Write a title and a message.");
    const result = await tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      await tenancy.needModule(tx, "parents");
      let students;
      if (classId) {
        const klass = await one(tx, sql`SELECT id, name, form_teacher_id, campus_id FROM gradepath.classes WHERE id = ${classId}`);
        if (!klass) throw new AppError(404, "Class not found.");
        if (klass.form_teacher_id !== user.id && !access.covers("announcements.post", klass.campus_id)) throw new AppError(403, "You can post to your own class only.");
        const term = await one(tx, sql`SELECT session_id FROM gradepath.terms WHERE is_current`);
        students = term ? (await rows(tx, sql`SELECT student_id FROM gradepath.enrolments WHERE class_id = ${classId} AND session_id = ${term.session_id}`)).map(r => r.student_id) : [];
      } else {
        if (!access.wide("announcements.post")) throw new AppError(403, "Only school admins can post to the whole school.");
        students = (await rows(tx, sql`SELECT id FROM gradepath.students WHERE status = 'active'`)).map(r => r.id);
      }
      const id = newId();
      await tx.execute(sql`INSERT INTO gradepath.announcements(id, school_id, class_id, title, body, created_by, created_at)
        VALUES (${id}, ${schoolId}, ${classId}, ${title}, ${body}, ${user.id}, ${now()})`);
      const school = await one(tx, sql`SELECT name FROM gradepath.schools WHERE id = ${schoolId}`);
      const { created } = await notifyGuardiansOf(tx, schoolId, students, { kind: "announcement", title: () => school.name + ": " + title, body: () => body, ref: () => "announcement:" + id });
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "announcement.post", target: id, detail: { classId } });
      return { id, created };
    });
    await deliverPending({ limit: 100 });
    return { id: result.id, notified: result.created };
  }

  async function listAnnouncements(user, schoolId) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async tx => (await rows(tx, sql`SELECT a.id, a.title, a.body, a.created_at, a.withdrawn_at, c.name AS class_name
      FROM gradepath.announcements a LEFT JOIN gradepath.classes c ON c.id = a.class_id ORDER BY a.created_at DESC LIMIT 50`))
      .map(r => ({ id: r.id, title: r.title, body: r.body, createdAt: Number(r.created_at), withdrawn: Boolean(r.withdrawn_at), audience: r.class_name || "Whole school" })));
  }

  async function withdrawAnnouncement(user, schoolId, id) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      const row = await one(tx, sql`SELECT a.id, a.created_by, c.campus_id FROM gradepath.announcements a LEFT JOIN gradepath.classes c ON c.id = a.class_id WHERE a.id = ${String(id)} AND a.withdrawn_at IS NULL`);
      if (!row) throw new AppError(404, "Announcement not found.");
      if (row.created_by !== user.id && !access.covers("announcements.post", row.campus_id)) throw new AppError(403, "Only its author or an admin can withdraw it.");
      await tx.execute(sql`UPDATE gradepath.announcements SET withdrawn_at = ${now()} WHERE id = ${row.id}`);
      return { withdrawn: true };
    });
  }

  /* A notice about one student (attendance or academic) to their guardians: form teacher of their class, or admins. */
  async function sendNotice(user, schoolId, input = {}) {
    const kind = input.kind === "attendance" ? "attendance" : input.kind === "academic" ? "academic" : "";
    const title = clean(input.title, 120), body = clean(input.body, 2000);
    if (!kind) throw new AppError(400, "Choose attendance or academic.");
    if (title.length < 2 || body.length < 2) throw new AppError(400, "Write a title and a message.");
    const result = await tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      await tenancy.needModule(tx, "parents");
      const student = await studentInSchool(tx, input.studentId);
      if (!access.covers("messages.send", student.campus_id)) {
        const mine = await one(tx, sql`SELECT 1 AS ok FROM gradepath.enrolments e JOIN gradepath.terms t ON t.session_id = e.session_id AND t.is_current
          JOIN gradepath.classes c ON c.id = e.class_id WHERE e.student_id = ${student.id} AND c.form_teacher_id = ${user.id}`);
        if (!mine) throw new AppError(403, "Only this student's form teacher or a school admin can send this.");
      }
      await notifyGuardiansOf(tx, schoolId, [student.id], { kind, title: () => title, body: () => body });
      const reached = (await one(tx, sql`SELECT count(*)::int AS n FROM gradepath.guardian_links l JOIN gradepath.guardians g ON g.id = l.guardian_id
        WHERE l.student_id = ${student.id} AND l.status = 'active' AND g.status = 'active' AND g.user_id IS NOT NULL`)).n;
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "notice." + kind, target: student.id });
      return { reached };
    });
    await deliverPending({ limit: 100 });
    return { guardians: result.reached };
  }

  /* Called after an admin publishes a class's results: one notice per child per term (repeat publishes add nothing). */
  async function resultsPublished(user, schoolId, { classId, termId }) {
    const result = await tenancy.may(user.id, schoolId, "results.publish", async (tx, roles, access) => {
      if (!(await one(tx, sql`SELECT gradepath.tenant_module('parents') AS ok`)).ok) return { created: 0 };
      const lock = await one(tx, sql`SELECT l.status, c.name AS class_name, gradepath.term_name(t.school_id, t.number) AS term_name, t.session_id, s.name AS session_name
        FROM gradepath.result_locks l JOIN gradepath.classes c ON c.id = l.class_id JOIN gradepath.terms t ON t.id = l.term_id
        JOIN gradepath.academic_sessions s ON s.id = t.session_id WHERE l.class_id = ${classId} AND l.term_id = ${termId}`);
      if (lock?.status !== "published") return { created: 0 };
      const students = (await rows(tx, sql`SELECT student_id FROM gradepath.enrolments WHERE class_id = ${classId} AND session_id = ${lock.session_id}`)).map(r => r.student_id);
      const termName = lock.term_name + " " + lock.session_name;
      return notifyGuardiansOf(tx, schoolId, students, {
        kind: "results", title: t => firstName(t.full_name) + "'s " + termName + " report card is ready",
        body: () => "Results for " + lock.class_name + " have been published.", ref: t => "results:" + termId + ":" + t.student_id
      });
    });
    await deliverPending({ limit: 100 });
    return { notified: result.created };
  }

  /* ---------- guardian side ---------- */

  async function inviteFor(user, token) {
    const digest = hash(clean(token, 40).toUpperCase());
    const bad = () => new AppError(400, "This code is wrong, used or expired. Ask the school for a new one.");
    const [invite] = await tenancy.withContext({ userId: user.id, credentialHash: digest, portal: true }, tx => rows(tx, sql`SELECT id, school_id, guardian_id, expires_at, accepted_at, revoked_at
      FROM gradepath.guardian_invites WHERE token_hash = ${digest}`));
    if (!invite || invite.accepted_at || invite.revoked_at || !(Number(invite.expires_at) > now())) throw bad();
    return { ...invite, digest };
  }

  async function checkIdentity(tx, user, guardian) {
    if (guardian.email !== String(user.email || "").toLowerCase()) throw new AppError(403, "This code is for " + guardian.email + ". Sign in with that email to use it.");
    if (guardian.status === "suspended") throw new AppError(403, "The school has paused this guardian account. Contact the school.");
    if (requireVerifiedEmail) {
      const me = await one(tx, sql`SELECT email_verified FROM gradepath.users WHERE id = ${user.id}`);
      if (!(Number(me?.email_verified) > 0)) throw new AppError(403, "Verify your email address first (Account page), then enter the code again.");
    }
  }

  /* What the code is for, before consenting: the school and the children's names. Nothing else. */
  async function previewInvite(user, input = {}) {
    const invite = await inviteFor(user, input.token);
    return tenancy.withContext({ userId: user.id, schoolId: invite.school_id, credentialHash: invite.digest, portal: true }, async tx => {
      const guardian = await one(tx, sql`SELECT id, email, status, full_name FROM gradepath.guardians WHERE id = ${invite.guardian_id}`);
      await checkIdentity(tx, user, guardian);
      const school = await one(tx, sql`SELECT name, status FROM gradepath.schools WHERE id = ${invite.school_id}`);
      if (school.status !== "active") throw new AppError(403, "This school's GradePath account is not active.");
      const children = await rows(tx, sql`SELECT s.full_name, l.relationship FROM gradepath.guardian_links l JOIN gradepath.students s ON s.id = l.student_id
        WHERE l.guardian_id = ${guardian.id} AND l.status = 'pending' ORDER BY s.full_name`);
      return { school: school.name, guardian: guardian.full_name, children: children.map(c => ({ fullName: c.full_name, relationship: c.relationship })), consentText: CONSENT_TEXT, consentVersion: CONSENT_VERSION };
    });
  }

  async function acceptInvite(user, input = {}) {
    if (input.consent !== true) throw new AppError(400, "Tick the consent box to link your children.");
    const invite = await inviteFor(user, input.token);
    return tenancy.withContext({ userId: user.id, schoolId: invite.school_id, credentialHash: invite.digest, portal: true }, async tx => {
      const guardian = await one(tx, sql`SELECT id, email, status, user_id FROM gradepath.guardians WHERE id = ${invite.guardian_id}`);
      await checkIdentity(tx, user, guardian);
      if (guardian.user_id && guardian.user_id !== user.id) throw new AppError(409, "This guardian record is already linked to another account. Contact the school.");
      const school = await one(tx, sql`SELECT name, status FROM gradepath.schools WHERE id = ${invite.school_id}`);
      if (school.status !== "active") throw new AppError(403, "This school's GradePath account is not active.");
      const [claimed] = await rows(tx, sql`UPDATE gradepath.guardian_invites SET accepted_at = ${now()}, accepted_by = ${user.id}
        WHERE id = ${invite.id} AND accepted_at IS NULL AND revoked_at IS NULL RETURNING id`);
      if (!claimed) throw new AppError(400, "This code is wrong, used or expired. Ask the school for a new one.");
      await tx.execute(sql`UPDATE gradepath.guardians SET user_id = ${user.id}, status = 'active', updated_at = ${now()} WHERE id = ${guardian.id}`);
      const linked = await rows(tx, sql`UPDATE gradepath.guardian_links SET status = 'active', consent_at = ${now()}, consent_by = ${user.id}, consent_version = ${CONSENT_VERSION}
        WHERE guardian_id = ${guardian.id} AND status = 'pending' RETURNING student_id`);
      for (const link of linked) await log(tx, { schoolId: invite.school_id, guardianId: guardian.id, userId: user.id, studentId: link.student_id, action: "consent.give", detail: CONSENT_VERSION });
      await tenancy.audit(tx, { schoolId: invite.school_id, actorId: user.id, action: "guardian.accept", target: guardian.id, detail: { children: linked.length } });
      return { school: school.name, children: linked.length };
    });
  }

  /* The user's guardian rows and links in every school, through their own-row policies only. */
  async function myLinks(userId) {
    return tenancy.withContext({ userId, portal: true }, tx => rows(tx, sql`SELECT g.id AS guardian_id, g.school_id, g.status AS guardian_status, g.email_notices,
        l.student_id, l.relationship, l.status AS link_status, l.consent_at
      FROM gradepath.guardians g JOIN gradepath.guardian_links l ON l.guardian_id = g.id WHERE g.user_id = ${userId}`));
  }

  /* Re-checks, inside the school's context, that this user may see this student right now. */
  async function authorised(tx, userId, studentId) {
    const row = await one(tx, sql`SELECT g.id AS guardian_id, s.full_name, s.admission_no, s.status AS student_status FROM gradepath.guardian_links l
      JOIN gradepath.guardians g ON g.id = l.guardian_id JOIN gradepath.students s ON s.id = l.student_id
      JOIN gradepath.schools sc ON sc.id = l.school_id
      WHERE l.student_id = ${studentId} AND g.user_id = ${userId} AND l.status = 'active' AND g.status = 'active' AND sc.status = 'active'`);
    if (!row) throw new AppError(404, "Child not found.");
    return row;
  }

  const PARENTS_OFF = "This school doesn't use the parent portal at the moment. Contact the school directly.";
  const portalOn = async tx => (await one(tx, sql`SELECT gradepath.tenant_module('parents') AS ok`)).ok;

  async function withChild(user, studentId, work) {
    const link = (await myLinks(user.id)).find(l => l.student_id === String(studentId || "") && l.link_status === "active" && l.guardian_status === "active");
    if (!link) throw new AppError(404, "Child not found.");
    return tenancy.withContext({ userId: user.id, schoolId: link.school_id, portal: true }, async tx => {
      const who = await authorised(tx, user.id, link.student_id);
      if (!await portalOn(tx)) throw new AppError(403, PARENTS_OFF);
      return work(tx, who, link.school_id);
    });
  }

  async function currentPlace(tx, studentId) {
    return one(tx, sql`SELECT t.id AS term_id, gradepath.term_name(t.school_id, t.number) AS term_name, s.name AS session_name, c.name AS class_name, c.id AS class_id FROM gradepath.terms t
      JOIN gradepath.academic_sessions s ON s.id = t.session_id
      LEFT JOIN gradepath.enrolments e ON e.session_id = t.session_id AND e.student_id = ${studentId}
      LEFT JOIN gradepath.classes c ON c.id = e.class_id WHERE t.is_current`);
  }

  /* Dashboard list: each child with school, class and term; pending links waiting for this guardian's consent. */
  async function children(user) {
    const links = await myLinks(user.id);
    const out = { children: [], pending: [] };
    for (const schoolId of new Set(links.map(l => l.school_id))) {
      await tenancy.withContext({ userId: user.id, schoolId, portal: true }, async tx => {
        const school = await one(tx, sql`SELECT name, status FROM gradepath.schools WHERE id = ${schoolId}`);
        if (school?.status !== "active" || !await portalOn(tx)) return;
        for (const link of links.filter(l => l.school_id === schoolId && l.guardian_status === "active")) {
          const student = await one(tx, sql`SELECT full_name, status FROM gradepath.students WHERE id = ${link.student_id}`);
          if (link.link_status === "pending") { out.pending.push({ studentId: link.student_id, fullName: student.full_name, school: school.name, relationship: link.relationship }); continue; }
          if (link.link_status !== "active") continue;
          const place = await currentPlace(tx, link.student_id);
          out.children.push({ studentId: link.student_id, fullName: student.full_name, school: school.name, left: student.status !== "active",
            className: place?.class_name || "", term: place ? place.term_name + ", " + place.session_name : "" });
          await log(tx, { schoolId, guardianId: link.guardian_id, userId: user.id, studentId: link.student_id, action: "view.list" });
        }
      });
    }
    const active = links.filter(l => l.guardian_status === "active");
    return { ...out, emailNotices: active.length ? active.some(l => l.email_notices) : true, consentText: CONSENT_TEXT, consentVersion: CONSENT_VERSION };
  }

  /* One child's page: profile basics, published terms with averages/positions/attendance, School Box exam scores,
     announcements for the school and the child's current class. */
  async function child(user, studentId) {
    return withChild(user, studentId, async (tx, who, schoolId) => {
      const place = await currentPlace(tx, String(studentId));
      const published = await rows(tx, sql`SELECT t.id AS term_id, t.number, s.name AS session_name, l.published_at FROM gradepath.result_locks l
        JOIN gradepath.terms t ON t.id = l.term_id JOIN gradepath.academic_sessions s ON s.id = t.session_id
        JOIN gradepath.enrolments e ON e.session_id = t.session_id AND e.class_id = l.class_id AND e.student_id = ${String(studentId)}
        WHERE l.status = 'published' ORDER BY s.name, t.number`);
      const terms = [];
      for (const term of published) {
        const card = await academics.publishedCardIn(tx, schoolId, String(studentId), term.term_id).catch(() => null);
        if (!card) continue;
        terms.push({ termId: term.term_id, name: card.term.name, className: card.class.name, average: card.overall.average, positionText: card.overall.positionText,
          classSize: card.classSize, subjects: card.overall.offered, daysOpen: card.comments.daysOpen, daysPresent: card.comments.daysPresent });
      }
      const exams = (await rows(tx, sql`SELECT exam_title, score, max_score, submitted_at FROM gradepath.exam_results WHERE student_id = ${String(studentId)}
        ORDER BY submitted_at DESC LIMIT 20`)).map(r => ({ title: r.exam_title, score: Number(r.score), maxScore: Number(r.max_score), submittedAt: Number(r.submitted_at) }));
      const notices = (await rows(tx, sql`SELECT a.title, a.body, a.created_at, c.name AS class_name FROM gradepath.announcements a LEFT JOIN gradepath.classes c ON c.id = a.class_id
        WHERE a.withdrawn_at IS NULL AND (a.class_id IS NULL OR a.class_id = ${place?.class_id || ""}) ORDER BY a.created_at DESC LIMIT 10`))
        .map(r => ({ title: r.title, body: r.body, createdAt: Number(r.created_at), audience: r.class_name || "Whole school" }));
      const school = await one(tx, sql`SELECT name FROM gradepath.schools WHERE id = ${schoolId}`);
      await log(tx, { schoolId, guardianId: who.guardian_id, userId: user.id, studentId: String(studentId), action: "view.child" });
      return {
        student: { id: String(studentId), fullName: who.full_name, admissionNo: who.admission_no, left: who.student_status !== "active" },
        school: school.name, className: place?.class_name || "", term: place ? place.term_name + ", " + place.session_name : "",
        terms, exams, announcements: notices
      };
    });
  }

  async function childReportCard(user, studentId, termId) {
    return withChild(user, studentId, async (tx, who, schoolId) => {
      const card = await academics.publishedCardIn(tx, schoolId, String(studentId), String(termId || ""));
      if (!card) throw new AppError(404, "This report card isn't published yet.");
      await log(tx, { schoolId, guardianId: who.guardian_id, userId: user.id, studentId: String(studentId), action: "view.report_card", detail: card.term.name });
      // Minimum necessary: other students' highest and lowest marks aren't part of a parent's copy.
      return { ...card, subjects: card.subjects.map(({ highest, lowest, ...subject }) => subject) };
    });
  }

  /* A link the school added after this guardian joined: they confirm it with consent, or decline it. */
  async function respondToLink(user, studentId, input = {}) {
    const link = (await myLinks(user.id)).find(l => l.student_id === String(studentId || "") && l.link_status === "pending" && l.guardian_status === "active");
    if (!link) throw new AppError(404, "Nothing waiting for that child.");
    const accept = input.accept === true;
    if (accept && input.consent !== true) throw new AppError(400, "Tick the consent box to link this child.");
    return tenancy.withContext({ userId: user.id, schoolId: link.school_id, portal: true }, async tx => {
      if (accept) {
        await tx.execute(sql`UPDATE gradepath.guardian_links SET status = 'active', consent_at = ${now()}, consent_by = ${user.id}, consent_version = ${CONSENT_VERSION}
          WHERE guardian_id = ${link.guardian_id} AND student_id = ${link.student_id} AND status = 'pending'`);
      } else {
        await tx.execute(sql`UPDATE gradepath.guardian_links SET status = 'revoked', revoked_at = ${now()}, revoked_by = ${user.id}, revoke_reason = 'Declined by guardian'
          WHERE guardian_id = ${link.guardian_id} AND student_id = ${link.student_id} AND status = 'pending'`);
      }
      await log(tx, { schoolId: link.school_id, guardianId: link.guardian_id, userId: user.id, studentId: link.student_id, action: accept ? "consent.give" : "consent.decline", detail: accept ? CONSENT_VERSION : "" });
      return { status: accept ? "active" : "revoked" };
    });
  }

  /* The guardian withdraws consent for one child: access stops at once; the school sees it in the guardians list. */
  async function withdrawConsent(user, studentId, input = {}) {
    const link = (await myLinks(user.id)).find(l => l.student_id === String(studentId || "") && l.link_status === "active");
    if (!link) throw new AppError(404, "Child not found.");
    const reason = clean(input.reason, 200) || "Withdrawn by guardian";
    return tenancy.withContext({ userId: user.id, schoolId: link.school_id, portal: true }, async tx => {
      await tx.execute(sql`UPDATE gradepath.guardian_links SET status = 'revoked', revoked_at = ${now()}, revoked_by = ${user.id}, revoke_reason = ${reason}
        WHERE guardian_id = ${link.guardian_id} AND student_id = ${link.student_id}`);
      await log(tx, { schoolId: link.school_id, guardianId: link.guardian_id, userId: user.id, studentId: link.student_id, action: "consent.withdraw", detail: reason });
      await tenancy.audit(tx, { schoolId: link.school_id, actorId: user.id, action: "guardian.withdraw", target: link.guardian_id, detail: { studentId: link.student_id } });
      return { withdrawn: true };
    });
  }

  /* The Parents page. What someone gets as a member of staff is in School Box (server/notices.mjs). */
  async function notifications(user) {
    return tenancy.withContext({ userId: user.id, portal: true }, async tx => {
      const list = await rows(tx, sql`SELECT n.id, n.kind, n.title, n.body, n.created_at, n.read_at, n.student_id FROM gradepath.notifications n
        WHERE n.user_id = ${user.id} AND n.ref NOT LIKE 'staff:%' ORDER BY n.created_at DESC LIMIT 50`);
      return { notifications: list.map(n => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, createdAt: Number(n.created_at), read: Boolean(n.read_at), studentId: n.student_id })),
        unread: list.filter(n => !n.read_at).length };
    });
  }

  async function markRead(user, input = {}) {
    const ids = Array.isArray(input.ids) ? input.ids.slice(0, 100).map(String) : [];
    return tenancy.withContext({ userId: user.id, portal: true }, async tx => {
      const done = input.all === true
        ? await rows(tx, sql`UPDATE gradepath.notifications SET read_at = ${now()} WHERE user_id = ${user.id} AND read_at IS NULL AND ref NOT LIKE 'staff:%' RETURNING id`)
        : ids.length ? await rows(tx, sql`UPDATE gradepath.notifications SET read_at = ${now()} WHERE user_id = ${user.id} AND read_at IS NULL
            AND id IN (${sql.join(ids.map(id => sql`${id}`), sql`, `)}) RETURNING id`) : [];
      return { marked: done.length };
    });
  }

  /* Email notices on or off, for every school this person is a guardian at. */
  async function setPreferences(user, input = {}) {
    const on = input.emailNotices === true;
    const schools = new Set((await myLinks(user.id)).map(l => l.school_id));
    for (const schoolId of schools) {
      await tenancy.withContext({ userId: user.id, schoolId, portal: true }, tx => tx.execute(sql`UPDATE gradepath.guardians SET email_notices = ${on}, updated_at = ${now()} WHERE user_id = ${user.id}`));
    }
    return { emailNotices: on };
  }

  return {
    linkFromApplication, notifyGuardiansOf, deliverPending, withChild,
    listGuardians, addGuardian, reinvite, setGuardianStatus, revokeLink, accessLog, postAnnouncement, listAnnouncements, withdrawAnnouncement,
    sendNotice, resultsPublished, previewInvite, acceptInvite, children, child, childReportCard, respondToLink, withdrawConsent,
    notifications, markRead, setPreferences, emailReady: () => Boolean(channels.email?.enabled)
  };
}
