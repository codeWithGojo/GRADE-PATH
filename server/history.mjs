// What a value was before an edit, for the two activity logs. An edit is kept as { changed: { name: { from, to } } } in the
// entry's detail. The log can never be edited or erased, so personal details (`quiet`) are kept by name only, without values.
import { sql } from "drizzle-orm";
import { inList, rows, staffName } from "./school-kit.mjs";

const LONGEST = 120, MOST_MARKS = 200;
const plain = value => value === null || value === undefined ? "" : value instanceof Date ? value.toISOString().slice(0, 10) : Array.isArray(value) ? value.map(plain).join(", ") : typeof value === "object" ? JSON.stringify(value) : value;
const short = value => typeof value === "string" && value.length > LONGEST ? value.slice(0, LONGEST - 1) + "…" : value;

/* Spread into an entry's detail. Empty when nothing changed. `before` is null for something new, which has no history. */
export function changes(before, after, { quiet = [] } = {}) {
  if (!before) return {};
  const changed = {};
  for (const [key, value] of Object.entries(after)) {
    const from = plain(before[key]), to = plain(value);
    if (from !== to) changed[key] = quiet.includes(key) ? {} : { from: short(from), to: short(to) };
  }
  return Object.keys(changed).length ? { changed } : {};
}

/* Marks that were already there and are now different or gone: [[student, assessment, from, to]]. `to` is null when cleared.
   `before` and `after` are keyed "student/assessment"; first entries aren't a change. */
export function markChanges(before, after, names) {
  const list = [];
  for (const [key, to] of after) {
    const from = before.get(key);
    if (from === undefined || from === to) continue;
    const [student, item] = key.split("/");
    list.push([student, names.get(item) || "", from, to]);
  }
  return list.length ? { marksChanged: list.length, marks: list.slice(0, MOST_MARKS) } : {};
}

/* What GradePath's own staff do to a school, centre or account, as opposed to what a school does itself. */
const OWN_AREAS = ["platform", "account", "support"], OWN = ["school.approve", "school.refuse", "school.review_start", "school.review_taken", "school.review_end", "school.suspend", "school.reactivate", "school.entitlement", "billing.plan", "billing.plan_modules", "billing.suspend", "billing.unsuspend",
  "announcement.publish", "announcement.withdraw", "centre.approved", "centre.rejected", "centre.suspended"];
export const isOwnAction = action => OWN_AREAS.includes(action.split(".")[0]) || OWN.includes(action);
export const ownAction = column => sql`(split_part(${column}, '.', 1) IN (${inList(OWN_AREAS)}) OR ${column} IN (${inList(OWN)}))`;

/* Splits an entry's detail into the plain facts and the list of changes: [{ name, from, to }], or [{ name }] without values. */
export function readChanges(action, detail) {
  const { changed = {}, marks = [], from, to, ...facts } = detail, list = Object.entries(changed).map(([name, c]) => ({ name, ...c }));
  const both = "from" in detail && "to" in detail, group = value => value !== null && typeof value === "object" && !Array.isArray(value);
  if (both && group(to)) { if (group(from)) list.push(...Object.entries(changes(flat(from), { ...blank(flat(from)), ...flat(to) }).changed || {}).map(([name, c]) => ({ name, ...c }))); else Object.assign(facts, flat(to)); }
  else if (both) list.push({ name: action.endsWith(".campus_transfer") ? "campusId" : "", from: plain(from), to: plain(to) });
  else if ("from" in detail) facts.from = from; else if ("to" in detail) facts.to = to;
  return { facts, changed: list, marks };
}
const flat = value => Object.fromEntries(Object.entries(value).flatMap(([k, v]) => v !== null && typeof v === "object" && !Array.isArray(v) ? Object.entries(v) : [[k, v]]));
const blank = value => Object.fromEntries(Object.keys(value).map(k => [k, null]));

/* Super Admin sees that a school changed something and which part, never the values: those belong to the school. */
export const withoutValues = entry => ({ facts: entry.facts, changed: entry.changed.map(c => ({ name: c.name })), marks: [] });

/* Entries about scores and results keep the term's id; people read its name. */
async function nameTerms(tx, schoolId, entries) {
  const ids = [...new Set(entries.map(e => e.facts.term).filter(t => typeof t === "string" && t))];
  if (!ids.length) return entries;
  const names = new Map((await rows(tx, sql`SELECT t.id, gradepath.term_name(t.school_id, t.number) || ', ' || s.name AS name FROM gradepath.terms t JOIN gradepath.academic_sessions s ON s.id = t.session_id WHERE t.school_id = ${schoolId} AND t.id IN (${inList(ids)})`)).map(t => [t.id, t.name]));
  return entries.map(e => names.has(e.facts.term) ? { ...e, facts: { ...e.facts, term: names.get(e.facts.term) } } : e);
}

/* Turns the ids inside a school's changes into names, for someone who may read that school's log. */
export async function nameChanges(tx, schoolId, list) {
  const entries = await nameTerms(tx, schoolId, list);
  const ids = [...new Set(entries.flatMap(e => [...e.changed.filter(c => /Id$/.test(c.name)).flatMap(c => [c.from, c.to]), ...e.marks.map(m => m[0])]).filter(v => typeof v === "string" && v))];
  if (!ids.length) return entries.map(e => ({ ...e, marks: [] }));
  const found = await rows(tx, sql`SELECT id, name FROM gradepath.campuses WHERE school_id = ${schoolId} AND id IN (${inList(ids)}) UNION ALL SELECT id, name FROM gradepath.departments WHERE school_id = ${schoolId} AND id IN (${inList(ids)})
    UNION ALL SELECT id, name FROM gradepath.classes WHERE school_id = ${schoolId} AND id IN (${inList(ids)}) UNION ALL SELECT id, full_name FROM gradepath.students WHERE school_id = ${schoolId} AND id IN (${inList(ids)})
    UNION ALL SELECT DISTINCT m.user_id, ${staffName(sql`m.user_id`)} FROM gradepath.school_memberships m WHERE m.school_id = ${schoolId} AND m.role IN ('owner', 'admin', 'teacher') AND m.user_id IN (${inList(ids)})`);
  const names = new Map(found.map(f => [f.id, f.name])), name = id => id ? names.get(id) || "someone or something since removed" : "";
  return entries.map(e => ({ ...e, changed: e.changed.map(c => /Id$/.test(c.name) ? { name: c.name.slice(0, -2), ...("from" in c && { from: name(c.from), to: name(c.to) }) } : c), marks: e.marks.map(([student, item, from, to]) => ({ student: name(student), item, from, to })) }));
}
