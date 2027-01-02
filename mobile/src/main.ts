/* Opening the app: read what is on the phone, show the right screens at once, then ask GradePath for news. */
import "./app.css";
import { again, back, checkStatus, me, openAlone, openSession, openTabs, owner, practice, setStart, showConnection, store, toTab, updatePlaces, type Tab } from "./app.ts";
import * as phone from "./native.ts";
import { older, readLink, type Target } from "./links.ts";
import { applyLook, lockOn } from "./settings.ts";
import { sendDrafts } from "./records.ts";
import { button, closeSheet, h, toast } from "./ui.ts";
import { confirmEmail, locked, login, reset, tooOld, welcome } from "./screens/auth.ts";
import { exams, sendExams } from "./screens/exam.ts";
import { countNotices, inbox, profile, remind, unread } from "./screens/profile.ts";
import { checkPayment } from "./screens/plus.ts";
import { practiceHome } from "./screens/practice.ts";
import { updates } from "./screens/updates.ts";
import { assignments, home, learn } from "./screens/student.ts";
import { ownRecord } from "./records.ts";
import { academics, approvals, classes, examinations, forgetSchool, notices, staffHome, students, waiting } from "./screens/staff.ts";
import { children } from "./screens/parent.ts";
import { sittings } from "./screens/centre.ts";
import { go } from "./app.ts";

const me_: Tab = { id: "profile", title: "Profile", icon: "user", view: profile, badge: () => me.place.kind === "student" ? unread.count : 0 };
const TABS: Record<string, () => Tab[]> = {
  student: () => [{ id: "home", title: "Home", icon: "home", view: home }, { id: "learn", title: "Learn", icon: "book", view: learn }, { id: "practice", title: "Practice", icon: "target", view: practiceHome }, { id: "exams", title: "Exams", icon: "exam", view: exams }, me_],
  teacher: () => [{ id: "home", title: "Home", icon: "home", view: () => staffHome(false) }, { id: "classes", title: "Classes", icon: "teach", view: classes }, { id: "students", title: "Students", icon: "people", view: () => students() }, { id: "notices", title: "Notifications", icon: "bell", view: notices, badge: () => waiting.notices }, me_],
  admin: () => [{ id: "home", title: "Overview", icon: "home", view: () => staffHome(true) }, { id: "academics", title: "Academics", icon: "teach", view: academics }, { id: "exams", title: "Examinations", icon: "exam", view: examinations }, { id: "approvals", title: "Approvals", icon: "approve", view: approvals, badge: () => waiting.approvals }, me_],
  parent: () => [{ id: "home", title: "Children", icon: "people", view: children }, { id: "notices", title: "Notifications", icon: "bell", view: inbox, badge: () => unread.count }, me_],
  invigilator: () => [{ id: "home", title: "Sittings", icon: "exam", view: sittings }, me_]
};
let version = __VERSION__, shut = false, wanted: Target | null = null, away = 0;
function begin() {
  if (shut) return;
  forgetSchool();
  if (older(version, me.status?.mobileApp?.minimum)) { openAlone(tooOld()); return; }
  if (me.expired && !owner()) { openTabs(TABS.student()); go(login()); return; }
  if (!owner() && store.getItem("guest") !== "1") { openAlone(welcome()); return; }
  openTabs(TABS[me.place.kind]());
  void countNotices(); void remind();
  if (wanted) follow(wanted);
}
setStart(begin);
function follow(t: Target) {
  if (shut) { wanted = t; return; }
  wanted = null;
  if ("token" in t) { go(t.screen === "reset" ? reset(t.token) : confirmEmail(t.screen, t.token)); return; }
  if (t.screen === "assignments") { if (me.place.kind === "student" && me.place.id) go(assignments(ownRecord(me.place.id))); return; }
  if (t.screen === "notices") { if (owner() && !toTab("notices")) go(inbox()); return; }
  toTab(t.screen);
}

/* Unsent answers go first, then everything else. */
let catching = false;
async function catchUp() {
  if (catching) return; catching = true;
  try {
    await checkStatus().catch(() => {});
    if (older(version, me.status?.mobileApp?.minimum)) { begin(); return; }
    if (!owner()) return;
    const sent = await sendExams(); if (sent) toast("Your saved mock answers were sent.", "good");
    if (await sendDrafts()) again();
    await checkPayment(true); await practice.sync(); await updatePlaces().catch(() => {}); await countNotices();
  } finally { catching = false; }
}
function lock() {
  shut = true;
  const show = () => openAlone(locked(() => { shut = false; begin(); }));
  show();
}
function news() {
  const latest = me.status?.mobileApp?.latest;
  if (!older(version, latest) || store.getItem("skipped") === latest || document.querySelector(".update")) return;
  const el = h("div", { class: "note info update" }, h("div", {}, h("p", {}, `Version ${latest} of GradePath is ready.`), h("div", { class: "buttons" }, button("See the update", () => { el.remove(); go(updates()); }, "primary"), button("Later", () => { store.setItem("skipped", latest!); el.remove(); }))));
  document.getElementById("main")?.prepend(el);
}

async function open() {
  await Promise.all([store.open(), phone.watchNetwork(), phone.version().then(v => { version = v; })]);
  applyLook(); matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyLook); void phone.lightBar(true);
  await openSession();
  if (owner() && lockOn()) lock(); else begin();
  void phone.ready(); showConnection();
  phone.onNetwork(on => { showConnection(); if (on) void catchUp(); });
  phone.onBack(() => { if (closeSheet()) return; if (shut) { phone.leaveApp(); return; } void back().then(moved => { if (!moved) phone.leaveApp(); }); });
  phone.onLink(url => { const t = readLink(url, __SITE__); if (t) follow(t); });
  phone.onReminder(screen => { const t = readLink("gradepath://open/" + screen, __SITE__); if (t) follow(t); });
  phone.onPause(() => { away = Date.now(); void store.flush(); });
  phone.onResume(() => { const gone = away && Date.now() - away; away = 0; if (owner() && lockOn() && !shut && gone > 120_000) covered(); if (gone > 30_000) void catchUp(); else void checkPayment(true); });
  phone.onWebClosed(() => void checkPayment(true));
  void catchUp().then(news);
}
/* Coming back after two minutes away: the screen underneath stays as it was, so an exam in progress isn't disturbed. */
function covered() {
  const cover = h("div", { style: "position:fixed;inset:0;z-index:50" }), app = document.getElementById("app")!; app.inert = true; shut = true;
  const view = locked(() => { cover.remove(); app.inert = false; shut = false; if (wanted) follow(wanted); });
  cover.append(view.el); view.el.style.height = "100%"; document.body.append(cover);
}
void open().catch(() => { document.getElementById("app")!.textContent = "GradePath couldn't open. Close it and try again."; void phone.ready(); });
