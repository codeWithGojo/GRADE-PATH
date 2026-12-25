/* Which reminders the phone should show, worked out from the student's own record. Nothing is sent anywhere. */
import type { Assignment, CalendarEvent, MockInfo } from "./types.ts";
export interface Reminder { id: number; at: number; title: string; body: string; open: string }
const HOUR = 3_600_000, MOST = 30; // an iPhone keeps 64 at most
const number = (text: string) => { let n = 7; for (const ch of text) n = (Math.imul(n, 31) + ch.charCodeAt(0)) | 0; return Math.abs(n) || 1; };
const time = (at: number) => new Date(at).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "numeric", minute: "2-digit", hour12: true });

export function planReminders({ assignments = [], mocks = [], events = [] }: { assignments?: Assignment[]; mocks?: MockInfo[]; events?: CalendarEvent[] }, now = Date.now()): Reminder[] {
  const list: Reminder[] = [], add = (key: string, at: number, title: string, body: string, open: string) => { if (at > now + 60_000) list.push({ id: number(key), at, title, body, open }); };
  for (const a of assignments) {
    if (!a.open || a.submission) continue;
    add("work-day:" + a.id, a.dueAt - 24 * HOUR, a.subject + " is due tomorrow", a.title + ", by " + time(a.dueAt), "assignments");
    add("work-soon:" + a.id, a.dueAt - 3 * HOUR, a.subject + " is due in 3 hours", a.title + ", by " + time(a.dueAt), "assignments");
  }
  for (const m of mocks) if (!m.done) {
    add("mock-soon:" + m.id, m.opensAt - HOUR, "Your mock opens in an hour", m.title + ", at " + time(m.opensAt), "exams");
    if (!m.started) add("mock-last:" + m.id, m.closesAt - 2 * HOUR, "Last 2 hours to start your mock", m.title + " must be started by " + time(m.closesAt), "exams");
  }
  for (const e of events) if (e.kind === "exam") add("event:" + e.id, Date.parse(e.startsOn + "T18:00:00+01:00") - 24 * HOUR, "Tomorrow: " + e.title, e.detail || "From your school's calendar", "exams");
  return list.sort((a, b) => a.at - b.at).slice(0, MOST);
}
