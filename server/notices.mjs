// Notifications for staff, and each person's own choices: which kinds they see, which they also get by email, and how their Today
// page is laid out (migration 028). A muted kind is left out when the list is read and when email is sent, so whoever causes a notice
// never needs to see another person's choices. Who is told that something waits is decided by the Approval Centre itself.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { STAFF, inList, lagosDay, num, one, rows, staffName, textArray } from "./school-kit.mjs";

export const KINDS = ["approval", "decision", "message"], PARTS = ["numbers", "waiting", "lessons", "events"];
/* What waits for a person can move, but not disappear. */
const ALWAYS = ["waiting"], AT_ONCE = 4, DAY = 86_400_000;
const TITLES = { results: "Results to approve: ", money: "Request to approve: ", leave: "Leave to decide: ", payroll: "Payroll to approve: ", journals: "Journal to approve: " };
/* The permissions that could let someone decide. The Approval Centre then says who really may. */
const HOLDERS = { results: ["results.review", "results.approve"], money: ["finance.approve"], leave: ["leave.manage"], payroll: ["salary.approve"], journals: ["ledger.approve"] };
/* Who asked, and how it stands, read as the person who just decided. */
const OUTCOME = {
  results: id => sql`SELECT r.submitted_by AS asker, coalesce(co.code, s.name || ', ' || c.name) AS title, r.status, r.updated_at AS at, (SELECT d.note FROM gradepath.result_decisions d WHERE d.submission_id = r.id AND d.decision = 'return') AS note
    FROM gradepath.result_submissions r LEFT JOIN gradepath.classes c ON c.id = r.class_id LEFT JOIN gradepath.subjects s ON s.id = r.subject_id LEFT JOIN gradepath.course_offerings o ON o.id = r.offering_id LEFT JOIN gradepath.courses co ON co.id = o.course_id WHERE r.id = ${id}`,
  money: id => sql`SELECT requested_by AS asker, title, status, decided_at AS at, decision_note AS note FROM gradepath.finance_requests WHERE id = ${id}`,
  leave: id => sql`SELECT user_id AS asker, 'Your leave from ' || to_char(starts_on, 'FMDD Mon YYYY') AS title, CASE status WHEN 'cancelled' THEN 'called_off' ELSE status END AS status, decided_at AS at, decision_note AS note FROM gradepath.leave_requests WHERE id = ${id}`,
  payroll: id => sql`SELECT coalesce(submitted_by, created_by) AS asker, name || ' payroll' AS title, CASE status WHEN 'draft' THEN 'returned' ELSE status END AS status, note FROM gradepath.payroll_runs WHERE id = ${id}`,
  journals: id => sql`SELECT requested_by AS asker, memo AS title, status, decided_at AS at, decision_note AS note FROM gradepath.ledger_journals WHERE id = ${id}`
};
const SAID = { approved: " was approved", rejected: " was rejected", returned: " was sent back", called_off: " was called off", cancelled: " was cancelled" };

export function createNotices(kit, { guardians, services }) {
  const { tenancy, now, newId } = kit;
  const MINE = user => sql`n.user_id = ${user.id} AND n.school_id = gradepath.tenant_school() AND (n.ref LIKE 'staff:%' OR n.kind = 'billing')
    AND NOT EXISTS (SELECT 1 FROM gradepath.staff_choices c WHERE c.school_id = n.school_id AND c.user_id = n.user_id AND n.kind = ANY (c.muted))`;

  /* ---------- a person's own list and choices ---------- */
  const unread = async (tx, user) => (await one(tx, sql`SELECT count(*)::int AS n FROM gradepath.notifications n WHERE ${MINE(user)} AND n.read_at IS NULL`)).n;
  async function choicesIn(tx, user) {
    const c = await one(tx, sql`SELECT muted, emails, today_order, today_hidden FROM gradepath.staff_choices WHERE school_id = gradepath.tenant_school() AND user_id = ${user.id}`);
    const order = (c?.today_order || []).filter(p => PARTS.includes(p));
    return { muted: c?.muted || [], emails: c?.emails || [], today: { order: [...order, ...PARTS.filter(p => !order.includes(p))], hidden: (c?.today_hidden || []).filter(p => PARTS.includes(p) && !ALWAYS.includes(p)) } };
  }
  const list = (user, schoolId) => tenancy.inSchool(user.id, schoolId, STAFF, async tx => {
    const found = await rows(tx, sql`SELECT n.id, n.kind, n.title, n.body, n.ref, n.created_at, n.read_at FROM gradepath.notifications n WHERE ${MINE(user)} ORDER BY n.created_at DESC, n.id LIMIT 50`), choices = await choicesIn(tx, user);
    return { notices: found.map(n => ({ id: n.id, kind: n.kind, about: n.ref.startsWith("staff:") ? n.ref.split(":")[2] : "", title: n.title, body: n.body, createdAt: num(n.created_at), read: Boolean(n.read_at) })), unread: await unread(tx, user),
      choices: KINDS.map(kind => ({ kind, on: !choices.muted.includes(kind), email: choices.emails.includes(kind) })), emailReady: guardians.emailReady() };
  });
  const read = (user, schoolId, input = {}) => tenancy.inSchool(user.id, schoolId, STAFF, async tx => {
    const ids = Array.isArray(input.ids) ? input.ids.slice(0, 100).map(String) : [];
    if (input.all === true || ids.length) await tx.execute(sql`UPDATE gradepath.notifications n SET read_at = ${now()} WHERE ${MINE(user)} AND n.read_at IS NULL AND ${input.all === true ? sql`true` : sql`n.id IN (${inList(ids)})`}`);
    return { unread: await unread(tx, user) };
  });

  /* { notices: { kind: { on, email } } } and/or { today: { order, hidden } }. Only this person's own row. */
  const save = (user, schoolId, input = {}) => {
    const has = input.notices && typeof input.notices === "object" ? input.notices : null, today = input.today && typeof input.today === "object" ? input.today : null;
    if (!has && !today) throw new AppError(400, "Choose what to change.");
    if (has && Object.keys(has).some(k => !KINDS.includes(k))) throw new AppError(400, "Unknown kind of notification.");
    const parts = key => { const ids = Array.isArray(today[key]) ? [...new Set(today[key].map(String))] : []; if (ids.some(p => !PARTS.includes(p))) throw new AppError(400, "Unknown part of Today."); return ids; };
    const order = today && parts("order"), hidden = today && parts("hidden");
    if (hidden?.some(p => ALWAYS.includes(p))) throw new AppError(400, "What is waiting for you always stays on Today. You can move it.");
    return tenancy.inSchool(user.id, schoolId, STAFF, async tx => {
      const c = await choicesIn(tx, user);
      for (const [kind, v] of Object.entries(has || {})) {
        const on = v?.on !== false, email = on && v?.email === true;
        c.muted = [...c.muted.filter(k => k !== kind), ...(on ? [] : [kind])]; c.emails = [...c.emails.filter(k => k !== kind), ...(email ? [kind] : [])];
      }
      if (today) c.today = { order, hidden };
      await tx.execute(sql`INSERT INTO gradepath.staff_choices(school_id, user_id, muted, emails, today_order, today_hidden, updated_at) VALUES (${schoolId}, ${user.id}, ${textArray(c.muted)}, ${textArray(c.emails)}, ${textArray(c.today.order)}, ${textArray(c.today.hidden)}, ${now()})
        ON CONFLICT (school_id, user_id) DO UPDATE SET muted = excluded.muted, emails = excluded.emails, today_order = excluded.today_order, today_hidden = excluded.today_hidden, updated_at = excluded.updated_at`);
      const saved = await choicesIn(tx, user);
      return { choices: KINDS.map(kind => ({ kind, on: !saved.muted.includes(kind), email: saved.emails.includes(kind) })), today: saved.today, unread: await unread(tx, user) };
    });
  };

  /* ---------- telling people about approvals ---------- */
  const add = (schoolId, people) => tenancy.withContext({ platform: true }, async tx => {
    for (const p of people) await tx.execute(sql`INSERT INTO gradepath.notifications(id, school_id, user_id, kind, title, body, ref, created_at, email_status)
      VALUES (${newId()}, ${schoolId}, ${p.userId}, ${p.kind}, ${p.title.slice(0, 160)}, ${(p.body || "").slice(0, 2000)}, ${p.ref}, ${now()}, ${guardians.emailReady() ? "pending" : "off"}) ON CONFLICT (user_id, kind, ref) WHERE ref <> '' DO NOTHING`);
  });
  /* The record is already saved when this runs, so a notice that fails is logged and the person's work still succeeds. */
  const quietly = async (work) => { try { await work(); await guardians.deliverPending({ limit: 20 }); } catch (error) { console.error("Staff notice failed:", error.message); } };
  const settle = (schoolId, kind, id) => tenancy.withContext({ platform: true }, tx => tx.execute(sql`UPDATE gradepath.notifications SET read_at = ${now()}, email_status = CASE email_status WHEN 'pending' THEN 'off' ELSE email_status END
    WHERE school_id = ${schoolId} AND kind = 'approval' AND starts_with(ref, ${"staff:approval:" + kind + ":" + id + ":"}) AND read_at IS NULL`));

  /* Staff who might be able to decide on this kind. The Approval Centre then says who really may. */
  const mightDecide = (schoolId, kind, except = "") => tenancy.withContext({ platform: true }, tx => rows(tx, sql`WITH staff AS (SELECT m.user_id, m.role FROM gradepath.school_memberships m WHERE m.school_id = ${schoolId} AND m.status = 'active' AND m.role IN ('owner', 'admin', 'teacher')),
        held AS (SELECT user_id, CASE role WHEN 'admin' THEN 'administrator' ELSE role END AS role_id FROM staff UNION SELECT a.user_id, a.role_id FROM gradepath.role_assignments a WHERE a.school_id = ${schoolId} AND a.revoked_at IS NULL AND a.user_id IN (SELECT user_id FROM staff))
      SELECT h.user_id, bool_or(h.role_id = 'owner') AS owner FROM held h JOIN gradepath.role_permissions p ON p.role_id = h.role_id AND p.permission IN (${inList(HOLDERS[kind])}) WHERE h.user_id <> ${except} GROUP BY h.user_id ORDER BY h.user_id LIMIT 60`));
  /* Something now waits: everyone the Approval Centre would let decide on it is told, and nobody else. A reminder says so again, under its own mark. */
  async function tellApprovers(actor, schoolId, kind, id, { title = TITLES[kind], body = "", mark } = {}) {
    const people = await mightDecide(schoolId, kind, actor.id);
    const told = [];
    for (let i = 0; i < people.length; i += AT_ONCE) told.push(...await Promise.all(people.slice(i, i + AT_ONCE).map(async ({ user_id: userId }) => {
      const item = await tenancy.inSchool(userId, schoolId, STAFF, async (tx, roles, access) => (await services[kind].pending(tx, { id: userId }, access)).find(x => x.id === id && x.can.approve));
      return item && { userId, kind: "approval", title: title + (item.title || item.memo), body, ref: ["staff:approval", kind, id, mark ?? (item.step ?? 0) + "-" + (item.askedAt ?? 0)].join(":") };
    })));
    await add(schoolId, told.filter(Boolean));
    return told.filter(Boolean).length;
  }

  /* ---------- reminders about money (migration 031) ---------- */
  /* Whoever asked reminds the people whose turn it is, once a day. */
  async function remind(user, schoolId, id) {
    const r = await tenancy.inSchool(user.id, schoolId, STAFF, tx => one(tx, sql`SELECT id, requested_by, requested_at, status FROM gradepath.finance_requests WHERE id = ${String(id)}`)), mark = "ask-" + lagosDay(now());
    if (!r || r.requested_by !== user.id) throw new AppError(404, "Request not found.");
    if (r.status !== "pending") throw new AppError(409, "Someone has already decided on this. Refresh.");
    if (lagosDay(num(r.requested_at)) === lagosDay(now())) throw new AppError(409, "You sent this today, and they were told then. You can remind them from tomorrow.");
    if (await tenancy.withContext({ platform: true }, tx => one(tx, sql`SELECT 1 FROM gradepath.notifications WHERE school_id = ${schoolId} AND kind = 'approval' AND ref = ${"staff:approval:money:" + r.id + ":" + mark} LIMIT 1`))) throw new AppError(409, "You already reminded them today.");
    if (!await tellApprovers(user, schoolId, "money", r.id, { title: "Reminder, still waiting: ", mark })) throw new AppError(409, "Nobody else can approve this yet. Ask the owner to give someone a role that can.");
    await quietly(async () => {});
    return { reminded: true };
  }
  /* Once a day, for requests with a deadline: the people whose turn it is, on the last working day before it is due or on the day; and once it
     is late, they and the owner, then once a week. Each goes out once, and what this run has no time for goes out in the next. */
  async function remindDue({ most = 500, forMs = 20_000 } = {}) {
    const began = Date.now(), today = lagosDay(now()), at = Date.parse(today), weekday = new Date(at).getUTCDay(), out = { sent: 0, requests: 0, failed: 0, left: 0 };
    if (weekday === 0 || weekday === 6) return out;
    const next = lagosDay(at + (weekday === 5 ? 3 : 1) * DAY);
    const due = await tenancy.withContext({ platform: true }, tx => rows(tx, sql`SELECT * FROM (SELECT r.id, r.school_id, r.due_on::text AS due_on, r.due_on < ${today}::date AS late, r.step || CASE WHEN r.due_on < ${today}::date THEN '-late-' || (${today}::date - r.due_on - 1) / 7 ELSE '-due' END AS mark
      FROM gradepath.finance_requests r WHERE r.status = 'pending' AND r.due_on <= ${next}::date) x WHERE NOT EXISTS (SELECT 1 FROM gradepath.notifications n WHERE n.school_id = x.school_id AND n.kind = 'approval' AND n.ref = 'staff:approval:money:' || x.id || ':' || x.mark) ORDER BY x.due_on, x.id LIMIT ${most}`));
    for (const [schoolId, list] of Map.groupBy(due, r => r.school_id)) {
      if (Date.now() - began > forMs) { out.left += list.length; continue; }
      // One school that can't be reached, or is suspended, never stops the others.
      try {
        const people = await mightDecide(schoolId, "money"), turns = new Map(list.map(r => [r.id, []]));
        for (const p of people) for (const item of await tenancy.inSchool(p.user_id, schoolId, STAFF, (tx, roles, access) => services.money.pending(tx, { id: p.user_id }, access))) if (item.can.approve) turns.get(item.id)?.push({ ...p, item });
        const notes = list.flatMap(r => { const who = turns.get(r.id), others = who.filter(p => !p.owner); // before it is late, the owner hears only when nobody else can do it
          return (r.late || !others.length ? who : others).map(p => ({ userId: p.user_id, kind: "approval", title: (r.late ? "Late: " : "Due soon: ") + p.item.title, body: "Due " + r.due_on.split("-").reverse().join("/") + (r.late ? ". It keeps waiting until someone decides." : "."), ref: "staff:approval:money:" + r.id + ":" + r.mark })); });
        await add(schoolId, notes); out.sent += notes.length; out.requests += new Set(notes.map(n => n.ref)).size;
      } catch (error) { out.failed++; console.error("Approval reminders failed for one school:", error.message); }
    }
    if (out.sent) await quietly(async () => {});
    return out;
  }
  /* Someone was asked to stand in. They are told, and can turn it down. */
  const standingIn = (user, schoolId, id, ended = false) => quietly(async () => {
    const s = await tenancy.withContext({ schoolId, platform: true }, tx => one(tx, sql`SELECT s.standin_id, s.person_id, ${staffName(sql`s.person_id`)} AS person, ${staffName(sql`s.standin_id`)} AS standin, to_char(s.starts_on, 'FMDD Mon YYYY') AS first, to_char(s.ends_on, 'FMDD Mon YYYY') AS last FROM gradepath.approval_standins s WHERE s.id = ${id} AND s.school_id = ${schoolId}`));
    if (s && ended) return add(schoolId, [[s.standin_id, "You no longer stand in for " + s.person], [s.person_id, s.standin + " no longer stands in for you"]].filter(([userId]) => userId !== user.id).map(([userId, title]) => ({ userId, kind: "approval", title, body: "For money approvals.", ref: "staff:approval:standin:" + id + ":ended" })));
    if (s) await add(schoolId, [{ userId: s.standin_id, kind: "approval", title: "You stand in for " + s.person, body: "For money approvals, from " + s.first + " to " + s.last + ". Their turns show in your Approval Centre, where you can also end this.", ref: "staff:approval:standin:" + id + ":new" }]);
  });
  const asked = (user, schoolId, kind, id) => quietly(() => tellApprovers(user, schoolId, kind, id));
  /* Taken back: nobody needs to look at it any more. */
  const closed = (user, schoolId, kind, id) => quietly(() => settle(schoolId, kind, id));
  /* A decision: the notices to approvers are done with, the next step's approvers are told, or the person who asked is. */
  const answered = (user, schoolId, kind, id) => quietly(async () => {
    await settle(schoolId, kind, id);
    const r = await tenancy.inSchool(user.id, schoolId, STAFF, tx => one(tx, OUTCOME[kind](id)));
    if (!r) return;
    if (["submitted", "pending"].includes(r.status)) return tellApprovers(user, schoolId, kind, id);
    if (!SAID[r.status] || !r.asker || r.asker === user.id) return;
    await add(schoolId, [{ userId: r.asker, kind: "decision", title: r.title + SAID[r.status], body: clean(r.note || "", 400), ref: ["staff:decision", kind, id, r.status + "-" + (r.at ?? now())].join(":") }]);
  });

  return { list, read, save, unread, choicesIn, asked, answered, closed, remind, remindDue, standingIn };
}
