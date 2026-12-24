// Support tickets. A person writes from the student site and sees only their own; GradePath's staff answer in Super Admin.
// Staff notes marked internal never leave Super Admin: the database hides them from everyone else (migration 019).
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { guarded, num, one, page, rows, text } from "./school-kit.mjs";
import { changes } from "./history.mjs";

export const TOPICS = { account: "My account", school: "School account", payment: "Payments and plans", practice: "Practice and JAMB", school_box: "School Box", other: "Something else" };
const message = value => { const body = clean(value, 4000); if (body.length < 2) throw new AppError(400, "Write a message."); return body; };
const setting = async (tx, key) => (await one(tx, sql`SELECT value FROM gradepath.platform_settings WHERE key = ${key}`))?.value;

export function createSupport(tenancy, { now = () => Date.now(), newId = () => randomUUID() } = {}) {
  const mine = (user, work) => guarded(() => tenancy.withContext({ userId: user.id }, work), { missing: "That ticket or school isn't yours." });
  const summary = t => ({ id: t.id, number: t.number, topic: t.topic, topicName: TOPICS[t.topic], subject: t.subject, status: t.status, priority: t.priority, createdAt: num(t.created_at), updatedAt: num(t.updated_at) });
  const say = (tx, ticket, author, body, { staff = false, internal = false } = {}) => tx.execute(sql`INSERT INTO gradepath.support_messages(id, ticket_id, author_id, from_staff, internal, body, at) VALUES (${newId()}, ${ticket}, ${author}, ${staff}, ${internal}, ${body}, ${now()})`);

  /* ---------- the person asking ---------- */
  const list = user => mine(user, async tx => ({ open: await setting(tx, "support.open") !== false, topics: TOPICS, tickets: (await rows(tx, sql`SELECT * FROM gradepath.support_tickets WHERE user_id = ${user.id} ORDER BY updated_at DESC LIMIT 50`)).map(summary) }));
  const read = (user, id) => mine(user, async tx => {
    const t = await one(tx, sql`SELECT * FROM gradepath.support_tickets WHERE id = ${String(id)} AND user_id = ${user.id}`);
    if (!t) throw new AppError(404, "Ticket not found.");
    return { ticket: summary(t), messages: (await rows(tx, sql`SELECT id, from_staff, body, at FROM gradepath.support_messages WHERE ticket_id = ${t.id} AND NOT internal ORDER BY at, id`)).map(m => ({ id: m.id, staff: m.from_staff, body: m.body, at: num(m.at) })) };
  });
  const create = (user, input = {}) => mine(user, async tx => {
    if (await setting(tx, "support.open") === false) throw new AppError(503, "Support isn't taking new messages right now. Please try again later.");
    const subject = text(input.subject, 120), body = message(input.message), id = newId();
    if (!Object.hasOwn(TOPICS, input.topic)) throw new AppError(400, "Choose what this is about.");
    if (subject.length < 3) throw new AppError(400, "Give your message a short subject.");
    const t = await one(tx, sql`INSERT INTO gradepath.support_tickets(id, user_id, school_id, topic, subject, created_at, updated_at) VALUES (${id}, ${user.id}, ${clean(input.schoolId, 64) || null}, ${input.topic}, ${subject}, ${now()}, ${now()}) RETURNING *`);
    await say(tx, id, user.id, body);
    return { ticket: summary(t) };
  });
  const reply = (user, id, input = {}) => mine(user, async tx => {
    const close = input.close === true, body = close ? "" : message(input.message);
    const t = await one(tx, sql`UPDATE gradepath.support_tickets SET status = ${close ? "closed" : "open"}, updated_at = ${now()} WHERE id = ${String(id)} AND user_id = ${user.id} RETURNING *`);
    if (!t) throw new AppError(404, "Ticket not found.");
    if (body) await say(tx, t.id, user.id, body);
    return { ticket: summary(t) };
  });

  /* ---------- GradePath's staff (Super Admin only) ---------- */
  const queue = (user, query = {}) => tenancy.asPlatform(user.id, async tx => {
    const { limit, offset } = page(query), status = clean(query.status, 12), who = "%" + clean(query.q, 60).replace(/[%_\\]/g, "\\$&") + "%";
    const found = await rows(tx, sql`SELECT t.*, u.email, s.name AS school, a.email AS assigned, count(*) OVER ()::int AS total FROM gradepath.support_tickets t JOIN gradepath.users u ON u.id = t.user_id LEFT JOIN gradepath.schools s ON s.id = t.school_id LEFT JOIN gradepath.users a ON a.id = t.assigned_to
      WHERE (${status} = '' OR t.status = ${status}) AND (t.subject ILIKE ${who} OR u.email ILIKE ${who} OR t.number ILIKE ${who}) ORDER BY (t.status = 'open') DESC, (t.priority = 'urgent') DESC, t.updated_at LIMIT ${limit} OFFSET ${offset}`);
    return { total: found[0]?.total ?? 0, tickets: found.map(t => ({ ...summary(t), email: t.email, school: t.school || "", assigned: t.assigned || "" })) };
  });
  const detail = (user, id) => tenancy.asPlatform(user.id, async tx => {
    const t = await one(tx, sql`SELECT t.*, u.email, u.display_name, s.name AS school FROM gradepath.support_tickets t JOIN gradepath.users u ON u.id = t.user_id LEFT JOIN gradepath.schools s ON s.id = t.school_id WHERE t.id = ${String(id)}`);
    if (!t) throw new AppError(404, "Ticket not found.");
    return { ticket: { ...summary(t), userId: t.user_id, email: t.email, name: t.display_name, schoolId: t.school_id, school: t.school || "", assignedTo: t.assigned_to || "" },
      staff: (await rows(tx, sql`SELECT s.user_id, u.email FROM gradepath.platform_staff s JOIN gradepath.users u ON u.id = s.user_id WHERE s.status = 'active' AND s.level IN ('super', 'support') ORDER BY u.email`)).map(s => ({ id: s.user_id, email: s.email })),
      messages: (await rows(tx, sql`SELECT m.*, u.email FROM gradepath.support_messages m LEFT JOIN gradepath.users u ON u.id = m.author_id WHERE m.ticket_id = ${t.id} ORDER BY m.at, m.id`)).map(m => ({ id: m.id, staff: m.from_staff, internal: m.internal, by: m.email || "", body: m.body, at: num(m.at) })) };
  });
  /* Returns who to email when there is a reply for them to read. */
  const answer = (user, id, input = {}) => guarded(() => tenancy.asPlatform(user.id, async tx => {
    const t = await one(tx, sql`SELECT t.*, u.email FROM gradepath.support_tickets t JOIN gradepath.users u ON u.id = t.user_id WHERE t.id = ${String(id)} FOR UPDATE OF t`);
    if (!t) throw new AppError(404, "Ticket not found.");
    const internal = input.internal === true, body = clean(input.message, 4000);
    const status = ["open", "answered", "closed"].includes(input.status) ? input.status : body && !internal ? "answered" : t.status;
    const priority = ["normal", "urgent"].includes(input.priority) ? input.priority : t.priority;
    const assigned = input.assignedTo === undefined ? t.assigned_to : clean(input.assignedTo, 64) || null;
    if (!body && status === t.status && priority === t.priority && assigned === t.assigned_to) throw new AppError(400, "Nothing to save. Write a reply or change something.");
    await tx.execute(sql`UPDATE gradepath.support_tickets SET status = ${status}, priority = ${priority}, assigned_to = ${assigned}, updated_at = ${now()} WHERE id = ${t.id}`);
    if (body) await say(tx, t.id, user.id, body, { staff: true, internal });
    await tenancy.audit(tx, { actorId: user.id, schoolId: t.school_id, action: body ? internal ? "support.note" : "support.reply" : "support.update", target: t.id, detail: { number: t.number, ...changes(t, { status, priority }) } });
    return { status, notify: body && !internal ? { to: t.email, number: t.number, subject: t.subject } : null };
  }), { missing: "That person can't be given tickets." });

  /* What to show on the student site now. `userId` may be blank for a visitor. */
  const announcements = (userId = "") => tenancy.withContext({ userId }, async tx => ({ announcements: (await rows(tx, sql`SELECT id, title, body, tone, ends_at FROM gradepath.platform_announcements
      WHERE withdrawn_at IS NULL AND starts_at <= ${now()} AND ends_at > ${now()} AND (audience = 'everyone' OR EXISTS (SELECT 1 FROM gradepath.school_memberships m WHERE m.user_id = ${userId} AND m.status = 'active' AND m.role IN ('owner', 'admin', 'teacher')))
      ORDER BY (tone = 'warning') DESC, starts_at DESC LIMIT 3`)).map(a => ({ id: a.id, title: a.title, body: a.body, tone: a.tone })) }));
  const signupsOpen = () => tenancy.withContext({}, async tx => await setting(tx, "signups.open") !== false);

  return { list, read, create, reply, queue, detail, answer, announcements, signupsOpen };
}
