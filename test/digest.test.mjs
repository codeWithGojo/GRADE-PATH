import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { migrate } from "../server/migrations.mjs";
import { weekAhead, createChannels, sendWeekAhead } from "../server/digest.mjs";
// Sunday 2026-12-20; next week is Mon 21 – Sun 27 Dec.
const state = {
  weeklyGoal: 120,
  tasks: [
    { title: "Revise Indices", date: "2026-12-22", minutes: 30, completed: "" },
    { title: "Revise Cells", date: "2026-12-21", minutes: 25, completed: "" },
    { title: "Done already", date: "2026-12-23", minutes: 30, completed: "2026-12-20" },
    { title: "Old task", date: "2026-12-15", minutes: 45, completed: "2026-12-15" },
    { title: "Too far", date: "2027-01-05", minutes: 30, completed: "" }
  ],
  exams: { JAMB: { date: "2027-04-20" } },
  attempts: [{ date: "2026-12-10", mock: 220 }, { date: "2026-12-18", mock: 248 }, { date: "2026-12-12", mock: null }]
};

test("week-ahead message lists next week's open tasks, countdown, last week and mock trend", () => {
  const message = weekAhead(state, "2026-12-20");
  assert.equal(message.subject, "Your week ahead: 2 tasks, JAMB in 121 days");
  assert.equal(message.empty, false);
  const lines = message.text.split("\n");
  assert.equal(lines[0], "Your plan for the week of Mon 21 Dec:");
  assert.equal(lines[1], "• Mon 21 Dec · Revise Cells (25 min)");
  assert.equal(lines[2], "• Tue 22 Dec · Revise Indices (30 min)");
  assert.ok(!message.text.includes("Done already") && !message.text.includes("Too far"));
  assert.match(message.text, /JAMB is in 121 days \(Tue 20 Apr\)\./);
  assert.match(message.text, /Last week: 75 of 120 minutes studied\./);
  assert.match(message.text, /Latest JAMB practice mock: 248 \/ 400 \(up 28\)\./);
  assert.match(message.text, /not exam results/);
  assert.match(message.text, /Turn these emails off/);
});

test("empty weeks are skipped and long weeks are trimmed", () => {
  assert.equal(weekAhead({ tasks: [] }, "2026-12-20").empty, true);
  const many = { tasks: Array.from({ length: 9 }, (_, i) => ({ title: "Task " + i, date: "2026-12-2" + (1 + (i % 7)), minutes: 20, completed: "" })) };
  const message = weekAhead(many, "2026-12-20");
  assert.match(message.text, /and 2 more in your Study Room/);
  assert.equal(message.subject, "Your week ahead: 9 tasks");
  assert.throws(() => weekAhead(state, "20-12-2026"), /YYYY-MM-DD/);
});

test("university assessments count for the countdown", () => {
  const message = weekAhead({ tasks: [], profiles: [{ name: "MTH 201", date: "2026-12-22" }] }, "2026-12-20");
  assert.equal(message.subject, "Your week ahead: plan your week, MTH 201 in 2 days");
  assert.equal(message.empty, false);
});

test("sender only emails verified, opted-in users with something to say", async () => {
  const db = new DatabaseSync(":memory:");
  migrate(db);
  const add = (id, email, verified, profile, data) => {
    db.prepare("INSERT INTO users (id, email, salt, password_hash, created) VALUES (?, ?, 's', 'h', 1)").run(id, email);
    db.prepare("UPDATE users SET email_verified=?, study_profile=? WHERE id=?").run(verified, JSON.stringify(profile), id);
    if (data) db.prepare("INSERT INTO workspace_backups VALUES (?, ?, 1)").run(id, typeof data === "string" ? data : JSON.stringify(data));
  };
  add("a", "ada@example.test", 1, { weekAhead: true }, state);
  add("b", "bola@example.test", 1, {}, state);                       // not opted in
  add("c", "chi@example.test", 0, { weekAhead: true }, state);       // not verified
  add("d", "dayo@example.test", 1, { weekAhead: true }, { tasks: [] }); // nothing to say
  add("e", "emeka@example.test", 1, { weekAhead: true }, "{broken");   // corrupt workspace
  add("f", "femi@example.test", 1, { weekAhead: true });               // never synced
  const sent = [];
  const channels = createChannels({ mailer: { enabled: true, send: async message => { sent.push(message); return true; } } });
  const preview = await sendWeekAhead(db, channels, { today: "2026-12-20", dryRun: true });
  assert.equal(sent.length, 0, "dry run sends nothing");
  assert.deepEqual(preview.previews.map(p => p.to), ["ada@example.test"]);
  const report = await sendWeekAhead(db, channels, { today: "2026-12-20" });
  assert.deepEqual({ sent: report.sent, skipped: report.skipped, failed: report.failed }, { sent: 1, skipped: 2, failed: 1 });
  assert.equal(sent[0].to, "ada@example.test");
  assert.match(sent[0].subject, /^Your week ahead/);
  const failing = createChannels({ mailer: { enabled: true, send: async () => false } });
  assert.equal((await sendWeekAhead(db, failing, { today: "2026-12-20" })).failed, 2);
  await assert.rejects(sendWeekAhead(db, createChannels({ mailer: { enabled: false } }), { today: "2026-12-20" }), /email channel is not configured/);
  await assert.rejects(sendWeekAhead(db, channels, { today: "2026-12-20", channel: "whatsapp" }), /whatsapp channel is not configured/);
});
