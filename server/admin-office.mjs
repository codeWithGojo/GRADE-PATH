// What GradePath's own staff can see and do in Super Admin. Every call goes through tenancy.asPlatform, which re-reads the
// staff list in the database. Counts and account details only: no student results, messages or salaries come through here.
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { guarded, num, one, page, rows, text } from "./school-kit.mjs";
import { MODULES } from "./tenancy.mjs";
import { issueToken } from "./account.mjs";
import { createGrowth } from "./growth.mjs";
import { changes, isOwnAction, ownAction, readChanges, withoutValues } from "./history.mjs";

const DAY = 86_400_000;
export const SCHEMA_VERSION = 29;
/* Everything the owner can switch here. The student site reads each one; a key that nothing reads doesn't belong in this list. */
export const SETTINGS = {
  "schools.approval": { name: "Check new schools first", about: "A new school waits until someone here approves it. Off, it opens at once." },
  "signups.open": { name: "New accounts", about: "Off, nobody can create a GradePath account. People who have one still sign in." },
  "support.open": { name: "Support messages", about: "Off, people can't send new support messages. They can still reply to old ones." }
};
const like = value => "%" + clean(value, 60).replace(/[%_\\]/g, "\\$&") + "%";

export function createOffice(tenancy, { mailer, siteUrl = "", fetcher = globalThis.fetch, payment = {}, now = () => Date.now(), newId = () => randomUUID() } = {}) {
  const as = (user, work, rules) => guarded(() => tenancy.asPlatform(user.id, work), rules);
  const log = (tx, user, action, target, detail = {}, schoolId = null) => tenancy.audit(tx, { schoolId, actorId: user.id, action, target, detail });

  const overview = user => as(user, async tx => {
    const s = await one(tx, sql`SELECT (SELECT count(*)::int FROM gradepath.schools WHERE status = 'pending') AS waiting, (SELECT count(*)::int FROM gradepath.schools WHERE status = 'reviewing') AS reviewing, (SELECT count(*)::int FROM gradepath.schools WHERE status = 'reviewing' AND checking_by = ${user.id}) AS mine, (SELECT count(*)::int FROM gradepath.schools WHERE status = 'active') AS schools,
      (SELECT count(*)::int FROM gradepath.schools WHERE status = 'suspended') AS suspended, (SELECT count(*)::int FROM gradepath.students WHERE status = 'active') AS students,
      (SELECT count(*)::int FROM gradepath.users) AS users, (SELECT count(*)::int FROM gradepath.users WHERE created > ${now() - 30 * DAY}) AS joined, (SELECT count(*)::int FROM gradepath.support_tickets WHERE status = 'open') AS tickets,
      (SELECT count(*)::int FROM gradepath.support_tickets WHERE status = 'open' AND priority = 'urgent') AS urgent, (SELECT count(*)::int FROM gradepath.centres WHERE status = 'pending') AS centres,
      (SELECT count(*)::int FROM gradepath.school_devices WHERE status = 'active') AS boxes`);
    const months = await rows(tx, sql`SELECT to_char(to_timestamp(created / 1000.0) AT TIME ZONE 'Africa/Lagos', 'YYYY-MM') AS month, count(*)::int AS n FROM gradepath.users WHERE created > ${now() - 183 * DAY} GROUP BY 1 ORDER BY 1`);
    return { ...s, months };
  });

  /* ---------- schools ---------- */
  const schools = (user, query = {}) => as(user, async tx => {
    const { limit, offset } = page(query), status = clean(query.status, 12), kind = clean(query.kind, 30), q = like(query.q);
    const list = await rows(tx, sql`SELECT s.id, s.name, s.slug, s.kind, s.place, s.status, s.created_at, s.submitted_at, c.email AS checker, o.email AS owner, count(*) OVER ()::int AS total,
        (SELECT count(*)::int FROM gradepath.students st WHERE st.school_id = s.id AND st.status = 'active') AS students
      FROM gradepath.schools s LEFT JOIN gradepath.users c ON c.id = s.checking_by LEFT JOIN LATERAL (SELECT u.email FROM gradepath.school_memberships m JOIN gradepath.users u ON u.id = m.user_id WHERE m.school_id = s.id AND m.role = 'owner' AND m.status = 'active' ORDER BY m.created_at LIMIT 1) o ON true
      WHERE (${status} = '' OR s.status = ${status}) AND (${kind} = '' OR s.kind = ${kind}) AND (s.name ILIKE ${q} OR s.slug ILIKE ${q} OR s.place ILIKE ${q} OR o.email ILIKE ${q})
      ORDER BY (s.status = 'pending') DESC, (s.status = 'reviewing') DESC, s.created_at DESC, s.id LIMIT ${limit} OFFSET ${offset}`);
    return { total: list[0]?.total ?? 0, schools: list.map(s => ({ id: s.id, name: s.name, slug: s.slug, kind: s.kind, place: s.place, status: s.status, checker: s.checker || "", owner: s.owner || "", students: s.students, createdAt: num(s.created_at), submittedAt: num(s.submitted_at) })) };
  });
  const school = (user, id) => as(user, async tx => {
    const s = await one(tx, sql`SELECT s.*, r.email AS reviewer, c.email AS checker FROM gradepath.schools s LEFT JOIN gradepath.users r ON r.id = s.reviewed_by LEFT JOIN gradepath.users c ON c.id = s.checking_by WHERE s.id = ${String(id)}`);
    if (!s) throw new AppError(404, "School not found.");
    const n = await one(tx, sql`SELECT (SELECT count(*)::int FROM gradepath.students WHERE school_id = ${s.id} AND status = 'active') AS students, (SELECT count(DISTINCT user_id)::int FROM gradepath.school_memberships WHERE school_id = ${s.id} AND status = 'active' AND role IN ('owner', 'admin', 'teacher')) AS staff,
      (SELECT count(*)::int FROM gradepath.campuses WHERE school_id = ${s.id} AND status = 'active') AS campuses, (SELECT count(*)::int FROM gradepath.classes WHERE school_id = ${s.id}) AS classes,
      (SELECT count(*)::int FROM gradepath.school_devices WHERE school_id = ${s.id} AND status = 'active') AS boxes, (SELECT max(last_sync_at) FROM gradepath.school_devices WHERE school_id = ${s.id}) AS synced,
      (SELECT max(at) FROM gradepath.audit_log WHERE school_id = ${s.id} AND actor_id IS NOT NULL AND NOT ${ownAction(sql`action`)}) AS used,
      (SELECT p.name FROM gradepath.billing_plans p WHERE p.code = gradepath.school_plan(${s.id})) AS plan`);
    const people = await rows(tx, sql`SELECT u.id, u.email, u.display_name, m.role FROM gradepath.school_memberships m JOIN gradepath.users u ON u.id = m.user_id WHERE m.school_id = ${s.id} AND m.role IN ('owner', 'admin') AND m.status = 'active' ORDER BY m.role DESC, u.email`);
    // tenant_module answers for the school in context; platform rights stay on.
    await tx.execute(sql`SELECT set_config('app.school_id', ${s.id}, true)`);
    const modules = await rows(tx, sql`SELECT m AS module, gradepath.tenant_module(m) AS on, gradepath.tenant_entitled(m) AS included, (SELECT allowed FROM gradepath.school_entitlements e WHERE e.school_id = ${s.id} AND e.module = m) AS own FROM unnest(ARRAY[${sql.join(Object.keys(MODULES).map(m => sql`${m}`), sql`, `)}]::text[]) m`);
    return { school: { id: s.id, name: s.name, slug: s.slug, kind: s.kind, status: s.status, phone: s.contact_phone, place: s.place, about: s.about, reviewNote: s.review_note, reviewedAt: num(s.reviewed_at), reviewer: s.reviewer || "", review: s.status === "reviewing" ? { by: s.checker || "", mine: s.checking_by === user.id, since: num(s.checking_at) } : null, createdAt: num(s.created_at), submittedAt: num(s.submitted_at),
      students: n.students, staff: n.staff, campuses: n.campuses, classes: n.classes, boxes: n.boxes, lastSyncAt: num(n.synced), lastUsedAt: num(n.used), plan: n.plan || "" },
      people: people.map(p => ({ id: p.id, email: p.email, name: p.display_name, role: p.role })),
      modules: modules.map(m => ({ key: m.module, name: MODULES[m.module].name, about: MODULES[m.module].about, on: m.on, included: m.included, own: m.own })) };
  });
  /* A school being checked, locked so two people can't act on it at once. */
  const checked = (tx, id) => one(tx, sql`SELECT s.id, s.status, s.checking_by, (SELECT u.email FROM gradepath.users u WHERE u.id = s.checking_by) AS checker FROM gradepath.schools s WHERE s.id = ${String(id)} FOR UPDATE OF s`);
  const byOther = (s, user) => s.status === "reviewing" && s.checking_by !== null && s.checking_by !== user.id;
  /* Puts one person's name on a school while they check it, so nobody does the same work or decides behind their back.
     Another person can take it over; that is recorded. */
  const review = (user, id, input = {}) => as(user, async tx => {
    if (!["start", "take_over", "put_back"].includes(input.step)) throw new AppError(400, "Choose what to do with the review.");
    const s = await checked(tx, id);
    if (!s) throw new AppError(404, "School not found.");
    if (!["pending", "reviewing"].includes(s.status)) throw new AppError(409, "This school isn't waiting for a decision. Refresh the page.");
    if (input.step === "put_back") {
      if (s.status !== "reviewing" || s.checking_by !== user.id) throw new AppError(409, "You aren't checking this school. Refresh the page.");
      await tx.execute(sql`UPDATE gradepath.schools SET status = 'pending', checking_by = NULL, checking_at = NULL, updated_at = ${now()} WHERE id = ${s.id}`);
      await log(tx, user, "school.review_end", s.id, {}, s.id);
      return { status: "pending" };
    }
    if (input.step === "start" && byOther(s, user)) throw new AppError(409, s.checker + " is already checking this school. Refresh the page.");
    if (s.checking_by !== user.id) {
      const taken = byOther(s, user);
      await tx.execute(sql`UPDATE gradepath.schools SET status = 'reviewing', checking_by = ${user.id}, checking_at = ${now()}, updated_at = ${now()} WHERE id = ${s.id}`);
      await log(tx, user, taken ? "school.review_taken" : "school.review_start", s.id, {}, s.id);
    }
    return { status: "reviewing" };
  });
  /* Approve or refuse a school that is waiting, or that this person is checking. The owner is told either way, and can correct a refused one. */
  const decide = async (user, id, input = {}) => {
    const approve = input.decision === "approve", note = clean(input.note, 400);
    if (!approve && input.decision !== "reject") throw new AppError(400, "Choose approve or refuse.");
    if (!approve && note.length < 3) throw new AppError(400, "Give a reason. The school's owner will see it.");
    const result = await as(user, async tx => {
      const held = await checked(tx, id);
      if (held && byOther(held, user)) throw new AppError(409, held.checker + " is checking this school. Take the review over first if they can't finish it.");
      const s = await one(tx, sql`UPDATE gradepath.schools SET status = ${approve ? "active" : "rejected"}, checking_by = NULL, checking_at = NULL, review_note = ${note}, reviewed_at = ${now()}, reviewed_by = ${user.id}, updated_at = ${now()} WHERE id = ${String(id)} AND status IN ('pending', 'reviewing') RETURNING id, name, status`);
      if (!s) throw new AppError(409, "This school isn't waiting for a decision. Refresh the list.");
      await log(tx, user, approve ? "school.approve" : "school.refuse", s.id, { note }, s.id);
      const owners = await rows(tx, sql`SELECT u.email FROM gradepath.school_memberships m JOIN gradepath.users u ON u.id = m.user_id WHERE m.school_id = ${s.id} AND m.role = 'owner' AND m.status = 'active'`);
      return { ...s, owners: owners.map(o => o.email) };
    });
    let emailed = 0;
    for (const to of result.owners) if (await mailer?.send({ to, subject: approve ? result.name + " is open on GradePath" : "GradePath needs a change before " + result.name + " can open", text: approve ? result.name + " is approved. Sign in to GradePath and open For schools to set it up." : "Reason: " + note + "\n\nSign in to GradePath and open For schools to correct the details and send them again." })) emailed += 1;
    return { status: result.status, emailed };
  };
  const setModule = (user, id, input = {}) => as(user, async tx => {
    if (!Object.hasOwn(MODULES, input.module) || ![true, false, null].includes(input.allowed)) throw new AppError(400, "Choose a module.");
    if (!await one(tx, sql`SELECT 1 AS ok FROM gradepath.schools WHERE id = ${String(id)}`)) throw new AppError(404, "School not found.");
    const old = (await one(tx, sql`SELECT allowed FROM gradepath.school_entitlements WHERE school_id = ${id} AND module = ${input.module}`))?.allowed ?? null, said = v => v === null ? "follows the plan" : v ? "included" : "not included";
    if (input.allowed === null) await tx.execute(sql`DELETE FROM gradepath.school_entitlements WHERE school_id = ${id} AND module = ${input.module}`);
    else await tx.execute(sql`INSERT INTO gradepath.school_entitlements(school_id, module, allowed, updated_by, updated_at) VALUES (${id}, ${input.module}, ${input.allowed}, ${user.id}, ${now()}) ON CONFLICT (school_id, module) DO UPDATE SET allowed = excluded.allowed, updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
    await log(tx, user, "school.entitlement", id, { module: MODULES[input.module].name, from: said(old), to: said(input.allowed) }, id);
    return { saved: true };
  });
  const planModules = (user, code, input = {}) => as(user, async tx => {
    const off = [...new Set([input.modulesOff ?? []].flat())];
    if (off.some(m => !Object.hasOwn(MODULES, m))) throw new AppError(400, "Choose modules from the list.");
    const old = await one(tx, sql`SELECT modules_off FROM gradepath.billing_plans WHERE code = ${String(code)} FOR UPDATE`), named = list => list.map(m => MODULES[m]?.name || m).sort();
    const p = await one(tx, sql`UPDATE gradepath.billing_plans SET modules_off = ${off.length ? sql`ARRAY[${sql.join(off.map(m => sql`${m}`), sql`, `)}]::text[]` : sql`'{}'::text[]`}, updated_by = ${user.id}, updated_at = ${now()} WHERE code = ${String(code)} AND category IN ('school', 'organisation') RETURNING code`);
    if (!p) throw new AppError(404, "That plan has no modules. Only school and organisation plans do.");
    await log(tx, user, "billing.plan_modules", p.code, { plan: p.code, ...changes({ modulesOff: named(old?.modules_off ?? []) }, { modulesOff: named(off) }) });
    return { modulesOff: off };
  });
  const planParts = user => as(user, async tx => Object.fromEntries((await rows(tx, sql`SELECT code, modules_off FROM gradepath.billing_plans WHERE category IN ('school', 'organisation')`)).map(p => [p.code, p.modules_off])));

  /* ---------- people ---------- */
  const users = (user, query = {}) => as(user, async tx => {
    const { limit, offset } = page(query), q = like(query.q), only = clean(query.status, 12);
    const list = await rows(tx, sql`SELECT u.id, u.email, u.display_name, u.email_verified, u.created, u.suspended_at, count(*) OVER ()::int AS total, (SELECT count(DISTINCT school_id)::int FROM gradepath.school_memberships m WHERE m.user_id = u.id AND m.status = 'active') AS schools, EXISTS (SELECT 1 FROM gradepath.platform_staff p WHERE p.user_id = u.id AND p.status = 'active') AS staff
      FROM gradepath.users u WHERE (u.email ILIKE ${q} OR u.display_name ILIKE ${q}) AND (${only} = '' OR (${only} = 'suspended') = (u.suspended_at IS NOT NULL)) ORDER BY u.created DESC, u.id LIMIT ${limit} OFFSET ${offset}`);
    return { total: list[0]?.total ?? 0, users: list.map(u => ({ id: u.id, email: u.email, name: u.display_name || "", verified: Boolean(u.email_verified), createdAt: num(u.created), suspended: Boolean(u.suspended_at), schools: u.schools, staff: u.staff })) };
  });
  const person = (user, id) => as(user, async tx => {
    const u = await one(tx, sql`SELECT * FROM gradepath.users WHERE id = ${String(id)}`);
    if (!u) throw new AppError(404, "Account not found.");
    await log(tx, user, "account.view", u.id);
    return { user: { id: u.id, email: u.email, name: u.display_name || "", verified: Boolean(u.email_verified), createdAt: num(u.created), suspendedAt: num(u.suspended_at), suspendReason: u.suspend_reason, sessions: (await one(tx, sql`SELECT count(*)::int AS n FROM gradepath.sessions WHERE user_id = ${u.id} AND expires > ${now()}`)).n,
      staff: Boolean(await one(tx, sql`SELECT 1 AS ok FROM gradepath.platform_staff WHERE user_id = ${u.id} AND status = 'active'`)), canEmail: Boolean(mailer?.enabled) },
      schools: (await rows(tx, sql`SELECT s.id, s.name, m.role, m.status FROM gradepath.school_memberships m JOIN gradepath.schools s ON s.id = m.school_id WHERE m.user_id = ${u.id} ORDER BY s.name, m.role`)),
      tickets: (await rows(tx, sql`SELECT id, number, subject, status FROM gradepath.support_tickets WHERE user_id = ${u.id} ORDER BY updated_at DESC LIMIT 10`)) };
  });
  const suspendUser = (user, id, input = {}) => as(user, async tx => {
    const suspend = input.suspended === true, reason = clean(input.reason, 200);
    if (suspend && reason.length < 3) throw new AppError(400, "Give a reason. The person will see it when they try to sign in.");
    if (id === user.id) throw new AppError(400, "You can't suspend your own account.");
    if (suspend && await one(tx, sql`SELECT 1 AS ok FROM gradepath.platform_staff WHERE user_id = ${String(id)} AND status = 'active'`)) throw new AppError(409, "This person works on GradePath. Remove them from Staff first.");
    if (!await one(tx, sql`UPDATE gradepath.users SET suspended_at = ${suspend ? now() : null}, suspend_reason = ${suspend ? reason : ""} WHERE id = ${String(id)} RETURNING id`)) throw new AppError(404, "Account not found.");
    if (suspend) await tx.execute(sql`DELETE FROM gradepath.sessions WHERE user_id = ${id}`);
    await log(tx, user, suspend ? "account.suspend" : "account.unsuspend", id, { reason });
    return { suspended: suspend };
  });
  const signOutUser = (user, id) => as(user, async tx => {
    const gone = await rows(tx, sql`DELETE FROM gradepath.sessions WHERE user_id = ${String(id)} RETURNING hash`);
    await log(tx, user, "account.sign_out", id, { sessions: gone.length });
    return { signedOut: gone.length };
  });
  /* Sends the person a link to choose a new password. Staff never see or set anyone's password. */
  const sendReset = async (user, id, db) => {
    if (!mailer?.enabled) throw new AppError(503, "Email isn't set up yet, so a reset link can't be sent.");
    const u = await as(user, tx => one(tx, sql`SELECT id, email FROM gradepath.users WHERE id = ${String(id)} AND suspended_at IS NULL`));
    if (!u) throw new AppError(404, "Account not found, or suspended.");
    const token = await issueToken(db, u.id, "reset");
    if (!await mailer.send({ to: u.email, subject: "Reset your GradePath password", text: "Reset your GradePath password (valid for 30 minutes):\n\n" + siteUrl + "/#reset=" + token + "\n\nIf you did not ask for this, you can ignore this email." })) throw new AppError(503, "The email couldn't be sent. Try again.");
    await as(user, tx => log(tx, user, "account.reset_link", u.id));
    return { sent: true };
  };

  /* ---------- announcements ---------- */
  const announcements = user => as(user, async tx => ({ announcements: (await rows(tx, sql`SELECT a.*, u.email FROM gradepath.platform_announcements a LEFT JOIN gradepath.users u ON u.id = a.created_by ORDER BY a.created_at DESC LIMIT 50`))
    .map(a => ({ id: a.id, title: a.title, body: a.body, audience: a.audience, tone: a.tone, startsAt: num(a.starts_at), endsAt: num(a.ends_at), by: a.email || "", state: a.withdrawn_at ? "withdrawn" : num(a.ends_at) <= now() ? "ended" : num(a.starts_at) > now() ? "scheduled" : "showing" })) }));
  const announce = (user, input = {}) => as(user, async tx => {
    const title = text(input.title, 100), body = clean(input.body, 600), starts = Number(input.startsAt) || now(), ends = Number(input.endsAt), id = newId();
    if (title.length < 3 || !body) throw new AppError(400, "Write a title and a message.");
    if (!Number.isSafeInteger(ends) || ends <= now() || ends <= starts) throw new AppError(400, "Choose an end time in the future, after the start.");
    if (ends - starts > 90 * DAY) throw new AppError(400, "Announcements show for up to 90 days.");
    await tx.execute(sql`INSERT INTO gradepath.platform_announcements(id, title, body, audience, tone, starts_at, ends_at, created_by, created_at) VALUES (${id}, ${title}, ${body}, ${input.audience === "schools" ? "schools" : "everyone"}, ${input.tone === "warning" ? "warning" : "info"}, ${Math.trunc(starts)}, ${ends}, ${user.id}, ${now()})`);
    await log(tx, user, "announcement.publish", id, { title });
    return { id };
  });
  const withdraw = (user, id) => as(user, async tx => {
    if (!await one(tx, sql`UPDATE gradepath.platform_announcements SET withdrawn_at = ${now()} WHERE id = ${String(id)} AND withdrawn_at IS NULL RETURNING id`)) throw new AppError(404, "Announcement not found.");
    await log(tx, user, "announcement.withdraw", id);
    return { withdrawn: true };
  });

  /* ---------- activity, health and settings ---------- */
  const activity = (user, query = {}) => as(user, async tx => {
    const before = Number(query.before) || 9e15, area = clean(query.area, 20), who = like(query.q);
    const list = await rows(tx, sql`SELECT l.id, l.action, l.target, l.detail, l.at, u.email, s.name AS school FROM gradepath.audit_log l LEFT JOIN gradepath.users u ON u.id = l.actor_id LEFT JOIN gradepath.schools s ON s.id = l.school_id
      WHERE l.at < ${before} AND (${area} = '' OR split_part(l.action, '.', 1) = ${area}) AND (${who} = '%%' OR u.email ILIKE ${who} OR s.name ILIKE ${who}) ORDER BY l.at DESC, l.id LIMIT 60`);
    const read = l => { const entry = readChanges(l.action, JSON.parse(l.detail || "{}")), { facts, changed } = isOwnAction(l.action) ? entry : withoutValues(entry); return { detail: facts, changed }; };
    return { entries: list.map(l => ({ id: l.id, action: l.action, by: l.email || "", school: l.school || "", ...read(l), at: num(l.at) })), next: list.length === 60 ? num(list.at(-1).at) : null };
  });
  async function health(user) {
    const started = performance.now();
    const d = await as(user, tx => one(tx, sql`SELECT (SELECT max(version) FROM gradepath.schema_migrations) AS version, pg_database_size(current_database()) AS bytes, (SELECT count(*)::int FROM gradepath.school_devices WHERE status = 'active' AND coalesce(last_sync_at, 0) < ${now() - 14 * DAY}) AS quiet,
      (SELECT count(*)::int FROM gradepath.sync_conflicts WHERE resolved_at IS NULL) AS conflicts, (SELECT coalesce(sum(failures), 0)::int FROM gradepath.billing_invoices WHERE last_failed_at > ${now() - 7 * DAY}) AS failed, (SELECT count(*)::int FROM gradepath.support_tickets WHERE status = 'open' AND updated_at < ${now() - 2 * DAY}) AS late`));
    const database = Math.round(performance.now() - started);
    const check = (name, ok, text) => ({ name, state: ok === null ? "off" : ok ? "ok" : "problem", text });
    let site = check("Student site", null, "No address is set.");
    if (siteUrl) {
      const from = performance.now();
      try { const r = await fetcher(siteUrl + "/api/status", { signal: AbortSignal.timeout(6000), redirect: "error" }), s = await r.json(), ms = Math.round(performance.now() - from); site = check("Student site", r.ok && s.online === true, r.ok && s.online ? "Answered in " + ms + " ms." : "It answered, but its service is off."); }
      catch { site = check("Student site", false, "No answer within 6 seconds."); }
    }
    return { at: now(), checks: [site, check("Database", database < 2000, "Answered in " + database + " ms. " + Math.round(num(d.bytes) / 1_048_576) + " MB used."),
      check("Database version", Number(d.version) === SCHEMA_VERSION, "At update " + d.version + (Number(d.version) === SCHEMA_VERSION ? ", as this app expects." : "; this app expects " + SCHEMA_VERSION + ".")),
      check("Email", mailer?.enabled ? true : null, mailer?.enabled ? "Set up." : "Not set up. Reset links and notices aren't sent."),
      check("Payments", payment.key ? d.failed === 0 : null, payment.key ? (payment.mode === "live" ? "Live mode. " : "Test mode. ") + (d.failed ? d.failed + " failed in 7 days." : "None failed in 7 days.") : "No Paystack key is set."),
      check("School Boxes", d.quiet === 0 && d.conflicts === 0, d.quiet + " linked but quiet for 14 days. " + d.conflicts + " results arrived twice with different marks."),
      check("Support", d.late === 0, d.late ? d.late + " waiting more than 2 days." : "Nobody has waited more than 2 days.")] };
  }
  const settings = user => as(user, async tx => {
    const saved = Object.fromEntries((await rows(tx, sql`SELECT key, value FROM gradepath.platform_settings`)).map(s => [s.key, s.value]));
    return { settings: Object.entries(SETTINGS).map(([key, s]) => ({ key, ...s, on: saved[key] !== false })) };
  });
  const saveSetting = (user, input = {}) => as(user, async tx => {
    if (!Object.hasOwn(SETTINGS, input.key) || typeof input.on !== "boolean") throw new AppError(400, "Choose a setting.");
    const old = await one(tx, sql`SELECT value FROM gradepath.platform_settings WHERE key = ${input.key}`);
    await tx.execute(sql`INSERT INTO gradepath.platform_settings(key, value, updated_by, updated_at) VALUES (${input.key}, ${JSON.stringify(input.on)}::jsonb, ${user.id}, ${now()}) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
    await log(tx, user, "platform.setting", input.key, { setting: SETTINGS[input.key].name, from: old?.value ?? true, to: input.on });
    return { on: input.on };
  });

  /* Study Pal questions each kind of account gets. Moved here from the student site. */
  const allowances = (user, ai = {}) => as(user, async tx => {
    const saved = Object.fromEntries((await rows(tx, sql`SELECT tier, allowance FROM gradepath.ai_limits`)).map(a => [a.tier, a.allowance]));
    return { allowances: [["free", "Free, each day", ai.freeLimit], ["plus", "Plus, each paid period", ai.plusLimit], ["admin", "GradePath staff, each day", ai.adminLimit]].map(([tier, name, usual]) => ({ tier, name, allowance: saved[tier] ?? usual ?? 0 })) };
  });
  const saveAllowance = (user, input = {}) => as(user, async tx => {
    if (!["free", "plus", "admin"].includes(input.tier) || !Number.isInteger(input.allowance) || input.allowance < 0 || input.allowance > 10_000) throw new AppError(400, "Choose a number from 0 to 10,000.");
    const old = await one(tx, sql`SELECT allowance FROM gradepath.ai_limits WHERE tier = ${input.tier}`);
    await tx.execute(sql`INSERT INTO gradepath.ai_limits(tier, allowance) VALUES (${input.tier}, ${input.allowance}) ON CONFLICT (tier) DO UPDATE SET allowance = excluded.allowance`);
    await log(tx, user, "platform.allowance", input.tier, { kind: input.tier, from: old?.allowance ?? "the usual number", to: input.allowance });
    return { tier: input.tier, allowance: input.allowance };
  });

  return { overview, growth: createGrowth(tenancy, { now }), allowances, saveAllowance, schools, school, decide, review, setModule, planModules, planParts, users, person, suspendUser, signOutUser, sendReset, announcements, announce, withdraw, activity, health, settings, saveSetting, moduleNames: Object.fromEntries(Object.entries(MODULES).map(([k, m]) => [k, m.name])) };
}
