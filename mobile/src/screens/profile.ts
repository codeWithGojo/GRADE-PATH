/* Profile, notifications, settings and About. */
import { api, choosePlace, drawTabs, get, go, live, me, owner, page, practice, signOut, start, store, unsentCount, type View } from "../app.ts";
import * as phone from "../native.ts";
import { applyLook, lockOn, look, remindersOn, setLook } from "../settings.ts";
import { ownRecord } from "../records.ts";
import { planReminders } from "../reminders.ts";
import type { Notice, Status, StudentRecord } from "../types.ts";
import Core from "@gradepath/core";
import { act, ago, ask, button, card, choices, empty, field, form, h, input, list, many, note, row, section, select, small, tag, textarea, toast, toggle, type IconName } from "../ui.ts";
import { leave, login, register } from "./auth.ts";
import { linkSchool, results, attendance, fees, assignments } from "./student.ts";
import { accept } from "./parent.ts";
import { linkText } from "./practice.ts";
import { openPlus, plusLine, sellsPlus } from "./plus.ts";
import { updates, updateWaiting } from "./updates.ts";
import { makers } from "../logo.ts";

const PLACE_ICON: Record<string, IconName> = { student: "book", teacher: "teach", admin: "school", parent: "people", invigilator: "exam" };
export const unread = { count: 0 };
export function profile(): View {
  const el = h("div", { class: "stack" }), draw = () => {
    const a = me.account, record = me.place.kind === "student" && me.place.id ? ownRecord(me.place.id) : null, others = me.places.filter(p => p !== me.place), unsent = unsentCount();
    el.replaceChildren(...[
      a ? card(h("h2", {}, a.name || a.email.split("@")[0]), small(a.email), h("div", { class: "tags" }, tag(me.place.text, "info"), a.emailVerified ? null : tag("Email not confirmed", "warn")), a.emailVerified || !me.status?.mailConfigured ? null : button("Send the confirmation email", e => void act(e, () => api("/account/verify/request", { method: "POST" }), "Sent. Check your inbox.")))
        : card(h("h2", {}, "You're not signed in"), h("p", { class: "muted" }, "Sign in to keep your practice on every device and to see your school."), h("div", { class: "buttons" }, button("Sign in", () => go(login()), "primary"), button("Create account", () => go(register())))),
      unsent ? note("warn", h("p", {}, "Some of your work is waiting to be sent. It goes by itself when you have a connection.")) : null,
      me.place.kind === "student" && sellsPlus() ? list([row({ icon: "trophy", title: "GradePath Plus", text: plusLine(), end: a?.billing?.active ? tag("On", "good") : null, onclick: () => openPlus() })]) : null,
      others.length ? section("Switch to", list(others.map(p => row({ icon: PLACE_ICON[p.kind], title: p.name, text: p.text, onclick: () => choosePlace(p) })))) : null,
      record ? section("My record", list([row({ icon: "results", title: "Results", onclick: () => go(results(record)) }), row({ icon: "approve", title: "Attendance", onclick: () => go(attendance(record)) }), row({ icon: "papers", title: "Assignments", onclick: () => go(assignments(record)) }), row({ icon: "money", title: "School fees", onclick: () => go(fees(record)) })])) : null,
      a && me.place.kind === "student" ? cgpa() : null,
      a && me.status?.schoolsOpen ? section("Schools", list([row({ icon: "link", title: "Enter a student code", text: "See your own school record", onclick: () => go(linkSchool()) }), row({ icon: "people", title: "Enter a parent code", text: "Follow your child's school", onclick: () => go(accept()) })])) : null,
      section("App", list([a ? row({ icon: "bell", title: "Notifications", end: unread.count ? tag(many(unread.count, "new", "new"), "info") : null, onclick: () => go(inbox()) }) : null, row({ icon: "settings", title: "Settings", onclick: () => go(settings()) }), a && me.status?.helpOpen ? row({ icon: "talk", title: "Help", text: "Write to GradePath", onclick: () => go(help()) }) : null, row({ icon: "down", title: "Updates", end: updateWaiting() ? tag("New version", "info") : null, onclick: () => go(updates()) }), row({ icon: "info", title: "About", onclick: () => go(about()) })])),
      a ? button("Sign out", () => void leave(), "danger", "out") : null].filter(n => n !== null));
  };
  return { title: "Profile", el, show: draw };
}
/* University students keep their courses on the website. The app reads that saved work and shows the figure, using the website's own sums. */
function cgpa() {
  const box = h("div", {});
  if (me.account?.studyProfile?.mode !== "university") return null;
  void get<{ backup: unknown }>("/workspace").then(({ data }) => { if (!data.backup) return; const s = Core.normalizeState(data.backup), r = Core.overall(s); if (r.gpa !== null) box.append(section("CGPA", card(h("p", { class: "big-score" }, r.gpa.toFixed(2), small(" / " + s.scale + ".00")), small(`${many(r.units, "unit")}, from your GradePath grade book. Change courses on the website.`)))); }).catch(() => {});
  return box;
}

/* ---------- notices to a student or parent ---------- */
export async function countNotices() { if (!owner() || !me.status?.schoolsOpen) { unread.count = 0; drawTabs(); return; } try { unread.count = (await api<{ unread: number }>("/notifications")).unread; } catch { /* the number is a nicety */ } drawTabs(); }
export function inbox(): View {
  const data = live<{ notifications: Notice[]; unread: number }>("/notifications", (d, reload) => {
    unread.count = d.unread; drawTabs();
    const read = (ids: object) => api("/notifications/read", { method: "POST", body: ids }).then(reload);
    return [d.unread ? button("Mark all as read", e => void act(e, () => read({ all: true }))) : null, d.notifications.length ? list(d.notifications.map(n => { const el = row({ icon: ({ results: "results", fees: "money", assignment: "papers", timetable: "calendar", announcement: "megaphone", jamb: "exam", message: "talk" } as Record<string, IconName>)[n.kind] || "bell", title: n.title, text: [n.body, ago(n.createdAt)].filter(Boolean).join(" "), onclick: () => { if (!n.read) void read({ ids: [n.id] }).catch(() => {}); } }); if (!n.read) { el.classList.add("unread"); el.append(h("span", { class: "sr" }, "New")); } return el; })) : empty("bell", "Nothing new", "News from your school shows here.")].filter(n => n !== null);
  });
  return { title: "Notifications", el: data.el, show: () => void data.load() };
}

/* ---------- settings ---------- */
export async function remind() {
  if (!remindersOn()) { await phone.setReminders([]); return; }
  if (me.place.kind !== "student" || !me.place.id) return;
  const d = await get<StudentRecord>(ownRecord(me.place.id).record).catch(() => null);
  if (d) await phone.setReminders(planReminders({ assignments: d.data.assignments, mocks: d.data.jamb?.mocks, events: d.data.calendar }));
}
function settings(): View {
  const el = h("div", { class: "stack" });
  return { title: "Settings", el, show: () => void phone.lockOffered().then(lock => {
    el.replaceChildren(...[section("Look", choices("Look", [["auto", "Same as phone"], ["light", "Light"], ["dark", "Dark"]], look(), v => { setLook(v); applyLook(); })),
      section("On this phone", list([toggle("Reminders", phone.native ? "Work due, mocks opening and exam dates" : "Available in the Android and iPhone app", remindersOn(), async on => { if (on && !await phone.allowReminders()) { toast(phone.native ? "Allow notifications for GradePath in your phone's settings." : "Reminders work in the phone app.", "bad"); return false; } store.setItem("reminders", on ? "1" : "0"); await remind(); return on; }),
        toggle("Lock GradePath", lock ? `Ask for your ${lock} to open the app` : "Set a screen lock on your phone first", lockOn(), async on => { if (!lock) { toast("Set up a screen lock on your phone first.", "bad"); return false; } if (!await phone.unlock()) return !on; store.setItem("lock", on ? "1" : "0"); return on; })])),
      section("Data", h("p", { class: "help" }, linkText()), h("p", { class: "help" }, "Notes and practice questions are inside the app and use no data.")),
      me.account ? section("Security", button("Sign out on every device", () => void (async () => { if (await ask("Sign out everywhere?", "Every phone and computer signed in to your account is signed out, this one too. Do this if you've lost a phone.", "Sign out everywhere", { danger: true })) await act(null, () => signOut(true)); })()), button("Delete my account", () => go(remove()), "danger")) : null].filter(n => n !== null));
  }) };
}
/* Both app shops require that an account can be deleted inside the app. It uses the website's own deletion. */
function remove(): View {
  const pass = input({ type: "password", autocomplete: "current-password" });
  return page("Delete my account", note("bad", h("p", {}, "This removes your account, practice and saved work for good. It can't be undone. Records your school keeps about you stay with the school.")), form([field("Your password", pass)], "Delete my account", async () => {
    if (!pass.value) throw new Error("Enter your password."); if (!await ask("Delete for good?", "There is no way to get this account back.", "Delete my account", { danger: true })) return;
    await api<Status>("/account", { method: "DELETE", password: true, body: { confirm: true, password: pass.value } }); pass.value = ""; toast("Your account is deleted.", "good"); await signOut(false, true);
  }));
}
function help(): View {
  const subject = input({ maxlength: 120 }), words = textarea({ rows: 6, maxlength: 4000 }), topic = select([], "");
  void api<{ topics: Record<string, string> }>("/support").then(d => { for (const [value, name] of Object.entries(d.topics)) topic.append(h("option", { value }, name)); }).catch(error => toast((error as Error).message, "bad"));
  return page("Help", form([field("About", topic), field("Subject", subject), field("What happened?", words, "Don't include your password.")], "Send", async () => { if (!subject.value.trim() || !words.value.trim()) throw new Error("Fill in both boxes."); await api("/support", { method: "POST", body: { topic: topic.value, subject: subject.value, message: words.value } }); toast("Sent. We'll reply in your messages on the website.", "good"); start(); }));
}
function about(): View {
  const v = small("");
  void phone.version().then(n => { v.textContent = "Version " + n; });
  return page("About", card(h("h2", {}, "GradePath"), v, h("p", {}, "Practice, notes and your school in one place."), small(`${practice.questions.length} practice questions are inside the app. Questions marked “GradePath original” are written by GradePath and are not official past questions.`)), button("Open the website", () => void phone.openWeb(__SITE__)), makers());
}
