/* Teachers and the school office. What shows depends on what the school allows this person, and the server checks every request again.
   Setting up a school, entering scores, payroll and accounts stay on the website, where there is room to do them safely. */
import { api, back, drawTabs, go, live, me, page, swapView, type View } from "../app.ts";
import * as phone from "../native.ts";
import { openFile } from "../records.ts";
import { messages } from "./parent.ts";
import type { Announcement, ApprovalCentre, Broadsheet, Dashboard, FeeReport, Insights, JambOffice, MockReport, Notice, Overview, Register, Request, ResultRequest, Resource, Sheet, StaffAssignment, StudentRow, Submissions, Trends } from "../types.ts";
import { act, ago, ask, bar, button, card, choices, day, empty, field, fill, form, h, input, list, many, measure, naira, note, row, score, section, select, sheet, small, stat, stats, tag, textarea, toast, today, when, type Tone } from "../ui.ts";

const at = (path: string) => `/schools/${me.place.id}/${path}`;
const some = <T,>(list: (T | null | false | undefined | "")[]) => list.filter(n => n !== null && n !== false && n !== undefined && n !== "") as T[];
const seen = <T,>(title: string, path: string | (() => string), render: (d: T, reload: () => Promise<void>) => (Node | null | false | undefined)[]): View & { again(): void } => { const data = live<T>(typeof path === "string" ? at(path) : () => at(path()), (d, reload) => some(render(d, reload))); return { title, el: data.el, show: () => void data.load(), again: () => void data.again() }; };
let known: Overview | null = null, knownFor = "";
const can = (d: { permissions: string[] }, ...keys: string[]) => keys.some(k => d.permissions.includes(k));
export const waiting = { approvals: 0, notices: 0 };
async function overview() { if (!known || knownFor !== me.place.id) { known = await api<Overview>(at("overview")); knownFor = me.place.id; } return known; }
export const forgetSchool = () => { known = null; waiting.approvals = waiting.notices = 0; };
const website = (what: string) => note("plain", h("p", {}, what), button("Open the website", () => void phone.openWeb(__SITE__ + "/school")));

/* ---------- Home and Overview ---------- */
export function staffHome(admin: boolean): View {
  const data = live<Dashboard>(at("dashboard"), d => {
    const w = d.waiting || {}, decide = ["results", "money", "leave", "payroll", "journals"].reduce((n, k) => n + (w[k] || 0), 0);
    waiting.approvals = decide; waiting.notices = d.unread; drawTabs();
    const jobs = some([...d.registersDue.map(r => row({ icon: "approve", title: "Take the register", text: r.className, onclick: () => go(register(r.classId, r.className)) })), d.toMark > 0 && row({ icon: "papers", title: many(d.toMark, "piece") + " of work to mark", onclick: () => go(assignments()) }), decide > 0 && row({ icon: "approve", title: many(decide, "request") + " to decide", onclick: () => go(approvals()) }), (w.messages || 0) > 0 && row({ icon: "talk", title: many(w.messages, "family", "families") + " waiting for a reply", onclick: () => go(inbox()) })]);
    return some([h("div", { class: "hero" }, h("p", {}, some([me.place.name, d.term]).join(", ")), card(jobs.length ? h("h2", {}, "Waiting for you") : h("h2", {}, "All caught up"), jobs.length ? h("div", {}, jobs) : h("p", { class: "muted" }, "Nothing is waiting for you."))),
      admin && d.school && stats(stat("Students", d.school.students), stat("Classes", d.school.classes), d.school.staff !== undefined && stat("Staff", d.school.staff), d.attendance && d.attendance.marked > 0 && stat("In school today", Math.round(d.attendance.present / d.attendance.marked * 100) + "%", many(d.attendance.registers, "register") + " taken")),
      d.fees && section("School fees this term", card(h("dl", {}, h("div", {}, `Billed: ${naira(d.fees.billed)}`), h("div", {}, `Paid: ${naira(d.fees.paid)}`), h("div", {}, h("strong", {}, `Outstanding: ${naira(d.fees.outstanding)}`))), d.fees.billed ? bar(d.fees.paid / d.fees.billed * 100, "Paid", "good") : null, button("Fees by class", () => go(money())))),
      d.lessons.length > 0 && section("Your lessons today", list(d.lessons.map(l => row({ icon: "clock", title: `${l.subject}, ${l.className}`, text: l.room || null, end: h("span", { class: "muted" }, `${l.starts}–${l.ends}`) })))),
      admin && section("Shortcuts", list(some([row({ icon: "megaphone", title: "Announcements", onclick: () => go(announcements(can(d, "announcements.post"))) }), can(d, "finance.report", "finance.view") && row({ icon: "money", title: "Financial summary", onclick: () => go(money()) }), row({ icon: "growth", title: "Trends", text: "Results, attendance and fees by term", onclick: () => go(trends()) }), row({ icon: "talk", title: "Messages from families", onclick: () => go(inbox()) }), row({ icon: "bell", title: "Notifications", text: d.unread ? many(d.unread, "new notice") : null, onclick: () => go(notices()) })]))),
      d.events.length > 0 && section("Coming up", list(d.events.slice(0, 5).map(e => row({ icon: "calendar", title: e.title, text: e.detail || null, end: day(e.startsOn) }))))]);
  });
  return { title: admin ? "Overview" : "Home", el: data.el, show: () => { void data.load(); void overview().catch(() => {}); } };
}

/* ---------- classes ---------- */
export function classes(): View {
  return seen<Overview>("Classes", "overview", o => {
    known = o; knownFor = me.place.id;
    const all = o.classes.filter(c => c.status === "active"), leads = can(o, "academics.manage", "results.view", "students.view"), mine = all.filter(c => c.formTeacherId === me.account?.id || c.subjects.some(s => s.teacherId === me.account?.id)), shown = leads ? all : mine;
    return [shown.length ? list(shown.map(c => row({ icon: "teach", title: c.name, text: some([many(c.students, "student"), c.formTeacherId === me.account?.id && "you are the class teacher"]).join(", "), onclick: () => go(classPage(c.id, c.name)) }))) : empty("teach", "No classes yet", "Classes show here once the school assigns you to one."),
      section("Classwork", list([row({ icon: "papers", title: "Assignments", onclick: () => go(assignments()) }), row({ icon: "file", title: "Learning materials", onclick: () => go(resources()) }), row({ icon: "megaphone", title: "Announcements", onclick: () => go(announcements(can(o, "announcements.post"))) })]))];
  });
}
function classPage(id: string, name: string): View {
  const el = h("div", { class: "stack" });
  return { title: name, el, show: () => void overview().then(o => {
    const c = o.classes.find(c => c.id === id), term = o.currentTerm, taught = o.subjects.filter(s => c?.subjects.some(x => x.subjectId === s.id && x.teacherId === me.account?.id)), off = (m: string) => o.modulesOff.includes(m);
    fill(el, stats(stat("Students", c?.students ?? "–"), stat("Level", c?.level || "–")), taught.length ? h("div", { class: "tags" }, taught.map(s => tag(s.name, "info"))) : null,
      list(some([!off("attendance") && (c?.formTeacherId === me.account?.id || can(o, "attendance.manage")) && row({ icon: "approve", title: "Register", text: "Mark who is here", onclick: () => go(register(id, name)) }), row({ icon: "people", title: "Students", onclick: () => go(students(id, name)) }), term && row({ icon: "results", title: "Results", text: term.name, onclick: () => go(broadsheet(id, name, term.id)) }), term && row({ icon: "growth", title: "How the class is doing", text: "Averages, weak topics and who needs help", onclick: () => go(insights(id, term.id)) })])));
  }).catch(error => fill(el, note("bad", h("p", {}, (error as Error).message)), button("Try again", () => swapView(classPage(id, name))))) };
}
export function students(classId = "", name = "Students"): View {
  const search = input({ type: "search", placeholder: "Name or admission number", "aria-label": "Find a student" }), found = h("div", {}); let shown = 40;
  const v = seen<{ students: StudentRow[] }>(name, "students" + (classId ? "?classId=" + classId : ""), d => {
    const draw = () => { const words = search.value.trim().toLowerCase(), all = d.students.filter(s => !words || s.fullName.toLowerCase().includes(words) || s.admissionNo.toLowerCase().includes(words)); fill(found, all.length ? [list(all.slice(0, shown).map(s => row({ icon: "user", title: s.fullName, text: some([s.admissionNo, s.className]).join(", "), end: s.status === "active" ? null : tag(s.status), onclick: () => go(student(s)) }))), all.length > shown ? button(`Show more (${all.length - shown} left)`, () => { shown += 60; draw(); }) : null] : empty("search", "No student found", d.students.length ? "Try fewer letters." : "Students show here once they are added to a class you teach.")); };
    search.oninput = () => { shown = 40; draw(); }; draw(); return [d.students.length > 8 && search, h("div", { class: "stack" }, found)];
  });
  found.className = "stack"; return v;
}
/* One student's results this term, from the class results this teacher may already see. */
function student(s: StudentRow): View {
  const box = h("div", { class: "stack" });
  return { title: s.fullName, el: h("div", { class: "stack" }, card(small("Admission number"), h("strong", { class: "selectable" }, s.admissionNo), small(s.className || "No class this session")), box), show: () => void (async () => {
    const term = (await overview().catch(() => null))?.currentTerm; if (!s.classId || !term) return;
    const data = live<Broadsheet>(at(`broadsheet?classId=${s.classId}&termId=${term.id}`), b => { const mine = b.students.find(x => x.id === s.id), rows = b.subjects.filter(x => mine?.subjects[x.id]?.total !== null && mine?.subjects[x.id] !== undefined); return mine && rows.length ? [stats(stat("Average", score(mine.average) + "%"), stat("Position", mine.positionText || "–", "of " + b.classSize)), section(b.term.name, card(...rows.map(x => measure(x.name, mine.subjects[x.id].total!, `${score(mine.subjects[x.id].total)}%, class ${score(x.average)}%`))))] : [empty("results", "No scores yet", "Results show here once they are entered this term.")]; });
    fill(box, data.el); await data.load();
  })() };
}
function broadsheet(id: string, name: string, term: string): View {
  return seen<Broadsheet>(name + " results", `broadsheet?classId=${id}&termId=${term}`, b => [h("div", { class: "tags" }, tag(b.term.name), tag(({ open: "Being entered", locked: "Locked", published: "Published" } as Record<string, string>)[b.lock.status] || b.lock.status, b.lock.status === "published" ? "good" : "warn")),
    b.subjects.some(s => s.entered) ? section("Subjects", card(...b.subjects.filter(s => s.average !== null).map(s => measure(s.name, s.average!, `${score(s.average)}% average, ${score(s.lowest)} to ${score(s.highest)}`)))) : empty("results", "No scores yet", "They show here as teachers enter them."),
    b.students.some(s => s.average !== null) && section("Students", list([...b.students].filter(s => s.average !== null).sort((a, c) => c.average! - a.average!).map(s => row({ title: s.fullName, text: s.positionText, end: score(s.average) + "%", onclick: () => go(student({ ...s, status: "active", classId: id, className: name })) })))), h("p", { class: "help" }, "Scores are entered and published on the GradePath website.")]);
}
const REASON: Record<string, string> = { "low-average": "low average", dropping: "falling" };
function insights(id: string, term: string): View {
  return seen<Insights>("How the class is doing", `insights?classId=${id}&termId=${term}`, d => [stats(stat("Students", d.classSize), stat("With results", d.assessed), d.trend.length > 0 && stat("Class average", score(d.trend.at(-1)!.average) + "%", d.trend.at(-1)!.change === null ? "" : (d.trend.at(-1)!.change! >= 0 ? "Up " : "Down ") + score(Math.abs(d.trend.at(-1)!.change!)))),
    section("Needs help", d.atRisk.length ? list(d.atRisk.map(s => row({ icon: "info", title: s.fullName, text: s.reasons.map(r => REASON[r] || r).join(", "), end: score(s.average) + "%" }))) : small(`No one is below ${d.rules.riskAverageBelow}% or has dropped ${d.rules.riskDrop} points.`)),
    section("Weak topics", d.topics.some(t => t.weak) ? card(...d.topics.filter(t => t.weak).slice(0, 10).map(t => measure(`${t.subject}: ${t.topic}`, t.percent, t.percent + "%", "warn"))) : small("Topics show here after the class writes exams on GradePath.")), d.trend.length > 1 && section("Average each term", card(...d.trend.filter(t => t.average !== null).map(t => measure(t.label, t.average!, score(t.average) + "%"))))]);
}

/* ---------- register ---------- */
function register(id: string, name: string): View {
  let date = today(); const marks = new Map<string, string>();
  const v = seen<Register>(name + " register", () => `attendance?classId=${id}&date=${date}`, (r, reload) => {
    marks.clear(); for (const s of r.students) marks.set(s.studentId, s.status);
    const left = h("p", { class: "help" }), count = () => { const n = [...marks.values()].filter(m => !m).length; left.textContent = n ? many(n, "student") + " not marked yet." : "Everyone is marked."; }, rows = h("div", { class: "stack" });
    const draw = () => { fill(rows, r.students.map(s => card(h("strong", {}, s.fullName), h("div", { class: "marks", role: "group", "aria-label": s.fullName }, [["present", "Present"], ["absent", "Absent"], ["late", "Late"], ["excused", "Excused"]].map(([value, text]) => h("button", { type: "button", class: "chip", "aria-pressed": String(marks.get(s.studentId) === value), onclick: (e: MouseEvent) => { marks.set(s.studentId, value); for (const b of (e.currentTarget as HTMLElement).parentElement!.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); count(); } }, text)))))); count(); }; draw();
    return [field("Day", input({ type: "date", value: date, max: today(), onchange: (e: Event) => { date = (e.target as HTMLInputElement).value || today(); v.again(); } })), r.taken && note("good", h("p", {}, "This register has been taken. You can still correct it.")), r.students.length ? button("Mark everyone present", () => { for (const s of r.students) if (!marks.get(s.studentId)) marks.set(s.studentId, "present"); draw(); }) : empty("people", "No students", "This class has no students yet."), rows,
      r.students.length > 0 && left, r.students.length > 0 && button("Save the register", e => void act(e, async () => { const set = r.students.filter(s => marks.get(s.studentId)); if (!set.length) throw new Error("Mark at least one student."); await api(at("attendance"), { method: "POST", body: { classId: id, date, marks: set.map(s => ({ studentId: s.studentId, status: marks.get(s.studentId), note: s.note })) } }); await reload(); }, "Register saved"), "primary")];
  });
  return v;
}

/* ---------- assignments and materials ---------- */
const STATE: Record<string, [string, Tone]> = { draft: ["Draft", "warn"], published: ["Open", "good"], closed: ["Closed", "plain"] };
function assignments(): View {
  return seen<{ assignments: StaffAssignment[] }>("Assignments", "assignments", d => [button("New assignment", () => go(newAssignment()), "primary"), d.assignments.length ? list(d.assignments.map(a => row({ icon: "papers", title: a.title, text: `${a.subject}, ${a.className}. ${a.status === "draft" ? "Students can't see it yet" : `${a.submitted} of ${a.classSize} handed in, ${a.graded} marked`}`, end: tag(...STATE[a.status]), onclick: () => go(marking(a.id)) }))) : empty("papers", "No assignments", "Set work and it shows here.")]);
}
/* Class and subject pairs this person teaches. */
async function teaching() { const { sheets } = await api<{ sheets: Sheet[] }>(at("my-sheets")); return sheets.filter(s => s.canEdit); }
function picker(sheets: Sheet[]) { const el = select(sheets.map((s): [string, string] => [s.classId + "|" + s.subjectId, `${s.subjectName}, ${s.className}`]), sheets[0].classId + "|" + sheets[0].subjectId); return { el, get: () => { const [classId, subjectId] = el.value.split("|"); return { classId, subjectId }; } }; }
const needsTeaching = (title: string, build: (p: ReturnType<typeof picker>) => Node): View => { const el = h("div", { class: "stack" }); let made = false; return { title, el, show: () => { if (!made) void teaching().then(s => { made = true; fill(el, s.length ? build(picker(s)) : empty("teach", "No subjects assigned", "The school hasn't given you a class and subject yet.")); }, e => fill(el, note("bad", h("p", {}, (e as Error).message)))); } }; };
const newAssignment = () => needsTeaching("New assignment", p => {
  const title = input({ maxlength: 120 }), words = textarea({ rows: 5, maxlength: 5000 }), tomorrow = new Date(Date.now() + 3 * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" }), due = input({ type: "datetime-local", value: tomorrow + "T17:00" }), most = input({ type: "number", inputmode: "decimal", min: 1, max: 1000, value: "20" });
  let file: { name: string; data: string } | null = null; const named = small("PDF or photo, up to 2 MB. Optional."), pick = input({ type: "file", accept: "application/pdf,image/jpeg,image/png", onchange: () => void act(null, async () => { const f = pick.files?.[0]; file = f ? await phone.readUpload(f) : null; named.textContent = file ? "Ready to send: " + file.name : ""; }) });
  return form([field("Class and subject", p.el), field("Title", title), field("Instructions", words), field("Due", due, "Nigerian time."), field("Out of", most), field("File", pick), named], "Save and send to the class", async () => {
    const dueAt = Date.parse(due.value + ":00+01:00"); if (title.value.trim().length < 2) throw new Error("Name the assignment."); if (!dueAt) throw new Error("Choose when it is due.");
    const { assignment } = await api<{ assignment: StaffAssignment }>(at("assignments"), { method: "POST", body: { ...p.get(), title: title.value, instructions: words.value, dueAt, maxScore: Number(most.value) } });
    try { if (file) await api(at(`assignments/${assignment.id}/attach`), { method: "POST", body: file, timeout: 60_000 }); await api(at("assignments/" + assignment.id), { method: "POST", body: { status: "published" } }); toast("Sent to the class", "good"); }
    catch (error) { toast(`Saved as a draft. ${(error as Error).message}`, "bad"); }
    swapView(marking(assignment.id));
  });
});
function marking(id: string): View {
  return seen<Submissions>("Assignment", "submissions/" + id, (d, reload) => {
    const a = d.assignment, move = (status: string, done: string) => (e: MouseEvent) => void act(e, async () => { await api(at("assignments/" + id), { method: "POST", body: { status } }); await reload(); }, done), handed = d.students.filter(s => s.submission?.submittedAt && (s.submission.answer || s.submission.files.length || s.submission.score === null));
    return [card(h("h2", {}, a.title), small(`${a.subject}, ${a.className}. Out of ${a.maxScore}. Due ${when(a.dueAt)}.`), a.instructions ? h("p", { class: "prewrap" }, a.instructions) : null, h("div", { class: "tags" }, tag(...STATE[a.status]))),
      a.status === "draft" ? button("Send to the class", move("published", "Sent to the class"), "primary") : a.status === "published" ? button("Close it", move("closed", "Closed")) : button("Open it again", move("published", "Open again")),
      a.status !== "draft" && section(`Work (${handed.length} of ${d.students.length} handed in)`, list(d.students.map(s => row({ icon: "user", title: s.fullName, text: s.submission ? `Handed in ${ago(s.submission.submittedAt)}${s.submission.late ? ", late" : ""}` : "Nothing yet", end: s.submission?.score !== null && s.submission ? `${score(s.submission.score)}/${a.maxScore}` : s.submission ? tag("To mark", "warn") : null, onclick: () => go(markOne(a, s)) }))))];
  });
}
function markOne(a: StaffAssignment, s: Submissions["students"][number]): View {
  const x = s.submission, mark = input({ type: "number", inputmode: "decimal", min: 0, max: a.maxScore, step: "any", value: x?.score ?? "" }), words = textarea({ rows: 4, maxlength: 3000 }, x?.feedback || "");
  return page(s.fullName, x ? card(small(`Handed in ${when(x.submittedAt)}${x.late ? ", late" : ""}`), x.answer ? h("p", { class: "prewrap" }, x.answer) : small("No written answer.")) : note("info", h("p", {}, "Nothing was handed in here. You can still give a mark for work on paper.")), x?.files.length ? list(x.files.map(f => row({ icon: "file", title: f.name, onclick: e => void act(e, () => openFile(at("files/"), f)) }))) : null,
    form([field(`Mark out of ${a.maxScore}`, mark), field("Feedback", words)], "Save mark", async () => { if (mark.value === "" || !(Number(mark.value) >= 0 && Number(mark.value) <= a.maxScore)) throw new Error(`Enter a mark from 0 to ${a.maxScore}.`); await api(at("submissions/" + a.id), { method: "POST", body: { studentId: s.studentId, score: mark.value, feedback: words.value } }); toast("Mark saved", "good"); await back(); }));
}
function resources(): View {
  return seen<{ resources: (Resource & { className: string })[] }>("Learning materials", "resources", d => [button("Add material", () => go(newResource()), "primary"), d.resources.length ? list(d.resources.flatMap(r => [row({ icon: r.url ? "link" : "file", title: r.title, text: `${r.subject}, ${r.className}`, ...(r.files[0] ? { onclick: e => void act(e, () => openFile(at("files/"), r.files[0])) } : {}) })])) : empty("file", "Nothing shared yet", "Files and links you share with a class show here.")]);
}
const newResource = () => needsTeaching("Add material", p => {
  const title = input({ maxlength: 120 }), url = input({ type: "url", inputmode: "url", autocapitalize: "none", placeholder: "https://" }); let file: { name: string; data: string } | null = null;
  const pick = input({ type: "file", accept: "application/pdf,image/jpeg,image/png", onchange: () => void act(null, async () => { const f = pick.files?.[0]; file = f ? await phone.readUpload(f) : null; }) });
  return form([field("Class and subject", p.el), field("Title", title), field("File", pick, "PDF or photo, up to 2 MB."), field("Or a link", url)], "Share with the class", async () => { await api(at("resources"), { method: "POST", body: { ...p.get(), title: title.value, url: url.value.trim(), ...(file ? { file } : {}) }, timeout: 60_000 }); toast("Shared", "good"); await back(); });
});

/* ---------- notices and announcements ---------- */
export function notices(): View {
  return seen<{ notices: (Notice & { about: string })[]; unread: number }>("Notifications", "my-notices", (d, reload) => { waiting.notices = d.unread; drawTabs();
    return [d.unread > 0 && button("Mark all as read", e => void act(e, async () => { await api(at("my-notices"), { method: "POST", body: { all: true } }); await reload(); })), d.notices.length ? list(d.notices.map(n => { const el = row({ icon: n.kind === "message" ? "talk" : n.kind === "approval" || n.kind === "decision" ? "approve" : "bell", title: n.title, text: some([n.body, ago(n.createdAt)]).join(". "), onclick: () => { if (!n.read) void api(at("my-notices"), { method: "POST", body: { ids: [n.id] } }).then(reload, () => {}); if (n.kind === "approval" || n.kind === "decision") go(approvals()); if (n.kind === "message") go(inbox()); } }); if (!n.read) el.classList.add("unread"); return el; })) : empty("bell", "Nothing new", "Requests, decisions and messages show here.")]; });
}
function announcements(whole: boolean): View {
  return seen<{ announcements: Announcement[] }>("Announcements", "announcements", d => [button("New announcement", () => go(newAnnouncement(whole)), "primary"), d.announcements.filter(a => !a.withdrawn).length ? h("div", { class: "stack" }, d.announcements.filter(a => !a.withdrawn).map(a => card(h("h3", {}, a.title), h("p", { class: "prewrap" }, a.body), small(`${a.audience}, ${ago(a.createdAt)}`)))) : empty("megaphone", "No announcements", "Announcements go to parents and guardians.")]);
}
function newAnnouncement(whole: boolean): View {
  const el = h("div", { class: "stack" }), title = input({ maxlength: 120 }), body = textarea({ rows: 6, maxlength: 2000 });
  return { title: "New announcement", el, show: () => { if (!el.childElementCount) void overview().then(o => {
    const to = o.classes.filter(c => c.status === "active" && (whole || c.formTeacherId === me.account?.id)).map((c): [string, string] => [c.id, c.name]); if (whole) to.unshift(["", "The whole school"]);
    if (!to.length) { fill(el, empty("megaphone", "Not available to you", "Class teachers can post to their own class, and the school office to everyone.")); return; }
    const who = select(to, to[0][0]);
    fill(el, form([field("To the parents of", who), field("Title", title), field("Message", body)], "Post", async () => { if (title.value.trim().length < 2 || body.value.trim().length < 2) throw new Error("Write a title and a message."); if (!await ask("Post this?", `Parents of ${who.selectedOptions[0].text === "The whole school" ? "every student" : who.selectedOptions[0].text} will be told.`, "Post")) return; await api(at("announcements"), { method: "POST", body: { title: title.value, body: body.value, ...(who.value ? { classId: who.value } : {}) } }); toast("Posted", "good"); await back(); }));
  }, e => fill(el, note("bad", h("p", {}, (e as Error).message)))); } };
}

interface Thread { studentId: string; guardianId: string; student: string; guardian: string; lastAt: number; unread: number }
export function inbox(): View {
  return seen<{ threads: Thread[] }>("Messages from families", "messages", d => [d.threads.length ? list(d.threads.map(t => { const el = row({ icon: "talk", title: t.guardian, text: `About ${t.student}, ${ago(t.lastAt)}`, end: t.unread ? tag(many(t.unread, "new", "new"), "info") : null, onclick: () => go(messages(at(`messages/${t.studentId}?guardianId=${t.guardianId}`), t.guardian, true, { guardianId: t.guardianId })) }); if (t.unread) el.classList.add("unread"); return el; })) : empty("talk", "No messages", "Messages from parents and guardians show here.")]);
}

/* ---------- academics and examinations (school office) ---------- */
export function academics(): View {
  return seen<Overview>("Academics", "overview", o => { known = o; knownFor = me.place.id; const all = o.classes.filter(c => c.status === "active"), total = all.reduce((n, c) => n + c.students, 0);
    return [stats(stat("Students", total), stat("Classes", all.length), stat("Subjects", o.subjects.length)), o.currentTerm && small(`${o.currentTerm.name}, ${o.currentTerm.sessionName}`), can(o, "students.view", "students.edit") && list([row({ icon: "people", title: "All students", onclick: () => go(students()) })]), section("Classes", all.length ? list(all.map(c => row({ icon: "teach", title: c.name, text: many(c.students, "student"), onclick: () => go(classPage(c.id, c.name)) }))) : small("No classes yet.")),
      section("Classwork", list([row({ icon: "papers", title: "Assignments", onclick: () => go(assignments()) }), row({ icon: "file", title: "Learning materials", onclick: () => go(resources()) }), row({ icon: "growth", title: "Trends", onclick: () => go(trends()) })])), website("Classes, scores and timetables are set up on the website.")]; });
}
export function examinations(): View {
  const el = h("div", { class: "stack" }), jamb = live<JambOffice>(at("jamb"), d => some([stats(stat("JAMB candidates", d.candidates.length, "for " + d.year), stat("Mocks", d.mocks.length)), section("Mocks", d.mocks.length ? list(d.mocks.map(m => row({ icon: "exam", title: m.title, text: `${when(m.opensAt)}${m.className ? ", " + m.className : ""}`, end: tag(m.phase === "open" ? "Open" : m.phase === "coming" ? "Coming" : "Closed", m.phase === "open" ? "good" : "plain"), onclick: () => go(mockReport(m.id, m.title)) }))) : small("No mocks are planned."))]));
  const dates = live<{ events: { id: string; kind: string; title: string; detail: string; startsOn: string }[] }>(at("calendar"), d => { const e = d.events.filter(e => e.kind === "exam"); return section("Exam dates", e.length ? list(e.map(x => row({ icon: "calendar", title: x.title, text: x.detail || null, end: day(x.startsOn) }))) : small("No exam dates in the school calendar.")); }, { rows: 1 });
  el.append(jamb.el, dates.el, website("Mocks are planned, and exam results published, on the website."));
  return { title: "Examinations", el, show: () => { void jamb.load(); void dates.load(); } };
}
function mockReport(id: string, title: string): View {
  return seen<MockReport>(title, "jamb-mocks/" + id, d => [stats(stat("Written by", d.sat), stat("Average", d.average === null ? "–" : score(d.average), "of 400"), stat("Highest", d.highest ?? "–"), stat("200 or more", d.over200)), small(`${when(d.mock.opensAt)} to ${when(d.mock.closesAt)}. ${d.mock.minutes} minutes.`),
    d.weakTopics.length > 0 && section("Weak topics", card(...d.weakTopics.map(t => measure(`${t.subject}: ${t.topic}`, t.percent, t.percent + "%", "warn")))), d.students.length > 0 && section("Scores", list(d.students.map(s => row({ title: s.name, text: s.className, end: `${s.score}/${s.max ?? 400}` })))), d.missed.length > 0 && section("Not written", list(d.missed.map(s => row({ title: s.name, text: s.className + (s.linked ? "" : ". No student account linked") }))))]);
}
function trends(): View {
  return seen<Trends>("Trends", "trends", d => [d.sees.results && section("Average each term", d.terms.some(t => t.average != null) ? card(...d.terms.filter(t => t.average != null).map(t => measure(`${t.name}, ${t.session}`, t.average!, score(t.average) + "%"))) : small("No published results yet.")), d.sees.attendance && section("Attendance", d.terms.some(t => t.attendance != null) ? card(...d.terms.filter(t => t.attendance != null).map(t => measure(`${t.name}, ${t.session}`, t.attendance!, score(t.attendance) + "%"))) : small("No registers yet.")), d.sees.fees && section("Fees collected", d.terms.some(t => t.fees?.billed) ? card(...d.terms.filter(t => t.fees?.billed).map(t => measure(`${t.name}, ${t.session}`, t.fees!.collected, `${score(t.fees!.collected)}% of ${naira(t.fees!.billed)}`))) : small("No invoices yet.")), d.years.length > 0 && section("Students each year", list(d.years.map(y => row({ title: y.name, end: y.students }))))]);
}
function money(): View {
  return seen<FeeReport>("Financial summary", "fee-report", d => [stats(stat("Billed", naira(d.billed)), stat("Paid", naira(d.paid)), stat("Outstanding", naira(d.outstanding)), stat("Overdue", naira(d.overdue))), section("By class", list(d.classes.map(c => row({ title: c.className, text: `${naira(c.paid)} paid of ${naira(c.billed)}`, end: c.outstanding ? naira(c.outstanding) : tag("Paid", "good") })))), website("Payments, expenses, payroll and accounts are kept on the website.")]);
}

/* ---------- Approval Centre ---------- */
const KIND = { results: "Results", money: "Money", leave: "Leave", payroll: "Payroll", journals: "Journal" }, PATH = { money: "finance-requests/", leave: "leave/", journals: "journals/" };
export function approvals(): View {
  let kind = "";
  const v = seen<ApprovalCentre>("Approvals", "approval-centre", (d, reload) => {
    waiting.approvals = d.waiting.length; drawTabs();
    const kinds = [...new Set(d.waiting.map(i => i.kind))], shown = d.waiting.filter(i => !kind || i.kind === kind);
    return [kinds.length > 1 && choices("Kind", [["", "All"], ...kinds.map((k): [string, string] => [k, KIND[k]])], kind, x => { kind = x; v.again(); }), shown.length ? h("div", { class: "stack" }, shown.map(i => decide(i, reload))) : empty("approve", "Nothing to decide", d.decides.length ? "Requests that need your decision show here." : "You don't decide any requests at this school."),
      d.mine.length > 0 && section("You asked for", list(d.mine.map(i => row({ title: i.title, text: `${KIND[i.kind]}, ${ago(i.askedAt)}`, end: tag("Waiting", "warn") })))), d.decided.length > 0 && section("Your latest decisions", list(d.decided.map(x => row({ title: x.title, text: some([x.about, x.note, ago(x.at)]).join(". "), end: tag(({ approve: "Approved", reject: "Rejected", return: "Sent back" } as Record<string, string>)[x.outcome] || x.outcome, x.outcome === "approve" ? "good" : "plain") }))))];
  });
  return v;
}
function decide(i: Request, reload: () => Promise<void>) {
  const facts = some([i.type, i.amount !== undefined && naira(i.amount), i.startsOn && (i.startsOn === i.endsOn ? day(i.startsOn) : `${day(i.startsOn)} to ${day(i.endsOn!)}`), i.days && many(i.days, "day")]).join(", ");
  const reason = (what: string) => new Promise<string>(done => { let words = ""; sheet(what, close => { const box = textarea({ rows: 3, maxlength: 400 }); return form([field("Reason", box, "They will see this.")], what, async () => { if (!box.value.trim()) throw new Error("Give a reason."); words = box.value.trim(); close(); }); }, () => done(words)); });
  const send = (e: MouseEvent, decision: string, note = "") => act(e, async () => { await api(at(PATH[i.kind as "leave"] + i.id + "/decision"), { method: "POST", body: { decision, ...(note ? { note } : {}), ...(i.kind === "money" ? { step: i.step } : {}) } }); await reload(); }, decision === "approve" ? "Approved" : "Rejected");
  return card(h("div", { class: "tags" }, tag(KIND[i.kind], "info")), h("h3", {}, i.title), facts ? h("p", {}, facts) : null, i.reason ? h("p", { class: "prewrap" }, `“${i.reason}”`) : null, small(`Asked by ${i.askedBy}, ${ago(i.askedAt)}`),
    i.standingFor ? small(`You would decide this as stand-in for ${i.standingFor}`) : null, i.dueOn ? (i.late ? h("div", { class: "tags" }, tag(`Late, was due ${day(i.dueOn)}`, "warn")) : small(`Due ${day(i.dueOn)}`)) : null,
    i.kind === "money" && Array.isArray(i.steps) && i.steps.length > 1 ? small(`Step ${(i.step ?? 0) + 1} of ${i.steps.length}: ${i.waitingFor}`) : null, i.together?.amount ? small(`Counted together with ${i.together.requests.join(", ")}: ${naira(i.together.amount)} in all`) : null,
    i.kind === "results" ? button("Look at the marks", () => go(resultRequest(i.id)), "primary") : i.kind === "payroll" ? website("Payroll is checked and approved on the website, where every line can be seen.") : i.can?.approve === false ? small("Someone else has to decide this one.")
      : h("div", { class: "buttons" }, button("Reject", e => { const at = { currentTarget: e.currentTarget } as MouseEvent; void reason("Reject").then(words => { if (words) void send(at, "reject", words); }); }, "danger"), button("Approve", e => { const at = { currentTarget: e.currentTarget } as MouseEvent; void ask("Approve this?", some([i.title, facts]).join(": ") + ".", "Approve").then(ok => { if (ok) void send(at, "approve"); }); }, "primary")));
}
function resultRequest(id: string): View {
  return seen<ResultRequest>("Results to check", "approvals/" + id, (r, reload) => {
    const box = textarea({ rows: 3, maxlength: 400 }), marked = r.students.filter(s => s.total !== null);
    return [card(h("h2", {}, r.title || some([r.subject, r.className]).join(", ")), r.stage ? small("Step: " + r.stage) : null), stats(stat("Students", r.students.length), stat("Marked", marked.length), stat("Average", marked.length ? score(marked.reduce((n, s) => n + s.total!, 0) / marked.length) : "–")), section("Marks", list(r.students.map(s => row({ title: s.fullName, text: s.grade || null, end: score(s.total) })))),
      r.history.length > 0 && section("So far", list(r.history.map(x => row({ title: (x.decision === "approve" ? "Approved" : "Sent back") + " by " + x.by, text: some([x.note, when(x.at)]).join(". ") })))), !r.can.approve && !r.can.sendBack && Boolean(r.can.why) && note("plain", h("p", {}, r.can.why)),
      r.can.approve && button("Approve these results", e => { const b = { currentTarget: e.currentTarget }; void ask("Approve these results?", "They move to the next step.", "Approve").then(ok => { if (ok) void act(b, async () => { await api(at(`approvals/${id}/decision`), { method: "POST", body: { decision: "approve", step: r.step } }); await reload(); }, "Approved"); }); }, "primary"), r.can.sendBack && section("Send back", form([field("What needs correcting?", box)], "Send back", async () => { if (!box.value.trim()) throw new Error("Say what needs correcting."); await api(at(`approvals/${id}/decision`), { method: "POST", body: { decision: "return", note: box.value } }); toast("Sent back", "good"); await reload(); }))];
  });
}
