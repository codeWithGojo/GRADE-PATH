// Sunday "week ahead" message. Email first; channels are an abstraction so WhatsApp can be added
// without touching the content builder or the sender. Opt-in lives in users.study_profile.weekAhead (default off).
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const R = require("../retention.js");

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const fmt = day => new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/* Pure: builds the message from a normalized workspace. `today` is YYYY-MM-DD (normally a Sunday). */
export function weekAhead(state, today) {
  if (!DAY.test(today || "")) throw new Error("today must be YYYY-MM-DD");
  const start = R.shift(R.monday(today), 7), end = R.shift(start, 6);
  const tasks = (state.tasks || []).filter(task => !task.completed && task.date >= start && task.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  const dates = { ...Object.fromEntries(Object.entries(state.mode === "university" ? {} : state.exams || {}).map(([name, plan]) => [name, { date: plan?.date }])) };
  if (state.mode === "university") for (const item of state.university?.assignments || []) if (item.due && !item.done) dates[item.title] = { date: item.due };
  for (const profile of state.profiles || []) if (profile?.date) dates[profile.name || profile.code || "Assessment"] = { date: profile.date };
  const exam = R.nextExam(dates, today);
  const pace = R.weekPace(state.tasks || [], state.weeklyGoal || 120, today);
  const mocks = (state.attempts || []).filter(attempt => Number.isInteger(attempt?.mock)).sort((a, b) => b.date.localeCompare(a.date));

  const lines = [];
  lines.push(tasks.length ? "Your plan for the week of " + fmt(start) + ":" : "You have nothing planned for the week of " + fmt(start) + " yet.");
  for (const task of tasks.slice(0, 7)) lines.push("• " + fmt(task.date) + " · " + task.title + " (" + task.minutes + " min)");
  if (tasks.length > 7) lines.push("• and " + (tasks.length - 7) + " more in your Study Room");
  if (!tasks.length) lines.push("Open the Study Room and press \"Suggest this week's plan\", or take a mock to get revision tasks.");
  lines.push("");
  if (exam) lines.push(exam.name + (exam.days === 0 ? " is today." : exam.days === 1 ? " is tomorrow." : " is in " + exam.days + " days (" + fmt(exam.date) + ")."));
  lines.push("Last week: " + pace.minutes + " of " + pace.goal + " minutes studied" + (pace.status === "done" ? ". Goal reached." : "."));
  if (mocks.length) {
    const [latest, previous] = mocks;
    const change = previous ? latest.mock - previous.mock : null;
    lines.push("Latest JAMB practice mock: " + latest.mock + " / 400" + (change === null ? "." : change === 0 ? " (same as before)." : " (" + (change > 0 ? "up " : "down ") + Math.abs(change) + ")."));
  }
  lines.push("", "Mock scores are practice estimates, not exam results.", "Turn these emails off any time in GradePath → Account.");

  const parts = [tasks.length ? tasks.length + (tasks.length === 1 ? " task" : " tasks") : "plan your week"];
  if (exam) parts.push(exam.name + " in " + exam.days + (exam.days === 1 ? " day" : " days"));
  return {
    subject: "Your week ahead: " + parts.join(", "),
    text: lines.join("\n"),
    /* Nothing planned, no exam, no study last week: skip rather than nag. */
    empty: !tasks.length && !exam && pace.minutes === 0 && !mocks.length
  };
}

/* Channels: same shape for every provider. WhatsApp is a stub until a provider is chosen. */
export function createChannels({ mailer } = {}) {
  return {
    email: { enabled: Boolean(mailer?.enabled), send: message => mailer.send(message) },
    whatsapp: { enabled: false, send: async () => { throw new Error("WhatsApp is not configured."); } },
    sms: { enabled: false, send: async () => { throw new Error("SMS is not configured."); } }
  };
}

const optedIn = raw => { try { return JSON.parse(raw || "{}").weekAhead === true; } catch { return false; } };

/* Sends to verified, opted-in users with a synced workspace. dryRun builds messages without sending. */
export async function sendWeekAhead(db, channels, { today, dryRun = false, channel = "email" } = {}) {
  const target = channels[channel];
  if (!dryRun && !target?.enabled) throw new Error("The " + channel + " channel is not configured.");
  const rows = await db.prepare(`
    SELECT users.id, users.email, users.study_profile, workspace_backups.data FROM users
    JOIN workspace_backups ON workspace_backups.user_id = users.id WHERE users.email_verified = 1
  `).all();
  const report = { sent: 0, skipped: 0, failed: 0, previews: [] };
  for (const row of rows) {
    if (!optedIn(row.study_profile)) { report.skipped += 1; continue; }
    let message;
    try { message = weekAhead(JSON.parse(row.data), today); } catch { report.failed += 1; continue; }
    if (message.empty) { report.skipped += 1; continue; }
    if (dryRun) { report.previews.push({ to: row.email, ...message }); continue; }
    const ok = await target.send({ to: row.email, subject: message.subject, text: message.text }).catch(() => false);
    if (ok) report.sent += 1; else report.failed += 1;
  }
  return report;
}
