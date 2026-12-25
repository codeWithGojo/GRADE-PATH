/* A student's Home and Learn, and every part of their school record. A parent sees the record screens for their child. */
import { api, choosePlace, go, live, me, owner, practice, refreshPlaces, start, toTab, type View } from "../app.ts";
import type { ApiError } from "../api.ts";
import * as phone from "../native.ts";
import { webLink } from "../links.ts";
import { downloaded, downloads, dropDraft, openFile, ownRecord, readDraft, removeDownload, sendDraft, showFile, writeDraft, type Draft, type Source } from "../records.ts";
import type { Assignment, Courses, FileInfo, Notes, NotesIndex, ReportCard, StudentRecord, Topic } from "../types.ts";
import { act, add, ago, bar, button, card, choices, clock, day, empty, field, fill, form, h, icon, input, list, many, measure, naira, note, rich, row, score, section, small, stat, stats, tag, textarea, toast, today, until, when, type IconName, type Tone } from "../ui.ts";
import { login } from "./auth.ts";
import { mockPage } from "./exam.ts";
import { player, setup } from "./practice.ts";

const some = <T,>(list: (T | null | false | undefined | "")[]) => list.filter(n => n !== null && n !== false && n !== undefined && n !== "") as T[];
/* One part of the record on a screen of its own. */
const part = (title: string, source: Source, render: (d: StudentRecord, reload: () => Promise<void>) => (Node | null | false | undefined)[]): View => { const data = live<StudentRecord>(source.record, (d, reload) => some(render(d, reload))); return { title, el: data.el, show: () => void data.load() }; };
const shortcut = (name: IconName, text: string, onclick: () => void) => h("button", { type: "button", class: "shortcut", onclick }, h("span", {}, icon(name, 24)), h("span", {}, text));
const weekday = () => new Date(today() + "T12:00:00+01:00").getUTCDay();
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const greeting = () => { const hour = Number(new Date().toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit" }).slice(0, 2)); return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"; };

/* ---------- Home ---------- */
function resume() { const s = practice.state.session; return s ? card(h("div", {}, h("p", { class: "eyebrow" }, "Practice in progress"), h("h2", {}, s.label)), bar(Object.keys(s.answers).length / s.questionIds.length * 100, "Answered"), small(`${Object.keys(s.answers).length} of ${s.questionIds.length} answered` + (s.endsAt ? ", " + clock(Math.max(0, s.endsAt - Date.now())) + " left" : "")), button("Continue", () => go(player()), "primary")) : null; }
export function home(): View {
  if (!me.place.id) {
    const el = h("div", { class: "stack" });
    return { title: me.account?.name ? "Hello, " + me.account.name.split(" ")[0] : "GradePath", el, show: () => {
      const p = practice.performance, on = resume();
      fill(el, h("div", { class: "hero" }, on || card(h("h2", {}, p.attempts ? "Ready for another set?" : "Start with a short set"), h("p", { class: "muted" }, p.attempts ? `You average ${p.average}% over ${many(p.attempts, "set")}.` : "Ten questions, with every answer explained."), button("Choose a set", () => go(setup()), "primary"))),
        h("div", { class: "shortcuts" }, shortcut("book", "Study notes", () => toTab("learn")), shortcut("target", "Practice", () => toTab("practice")), shortcut("exam", "Exams", () => toTab("exams")), shortcut("user", "Profile", () => toTab("profile"))),
        !owner() ? note("info", h("p", {}, "You're studying without an account. Sign in to keep your practice and see your school."), button("Sign in", () => go(login()))) : me.status?.schoolsOpen ? list([row({ icon: "school", title: "Does your school use GradePath?", text: "Enter your student code to see results, timetable and assignments", onclick: () => go(linkSchool()) })]) : null,
        p.weakest ? section("Where you stand", card(measure(p.strongest!.subject, p.strongest!.accuracy, p.strongest!.accuracy + "%"), measure(p.weakest.subject, p.weakest.accuracy, p.weakest.accuracy + "%"))) : null);
    } };
  }
  const source = ownRecord(me.place.id), data = live<StudentRecord>(source.record, d => {
    const mock = d.jamb?.mocks.find(m => !m.done && (m.writing || m.phase === "open")), due = d.assignments.filter(a => a.open && !a.submission).sort((a, b) => a.dueAt - b.dueAt), lessons = lessonsOn(d, weekday()), latest = d.terms?.[0], events = d.calendar.filter(e => e.endsOn >= today()).slice(0, 3);
    const top = mock ? card(h("div", {}, h("p", { class: "eyebrow" }, mock.writing ? "Your mock is running" : "A mock is open"), h("h2", {}, mock.title)), small(`Start by ${when(mock.closesAt)}. ${many(mock.minutes, "minute")}.`), button(mock.writing ? "Go on with it" : "Open the mock", () => go(mockPage(source.id, mock)), "primary"))
      : resume() || (due[0] ? card(h("div", {}, h("p", { class: "eyebrow" }, "Due " + until(due[0].dueAt)), h("h2", {}, due[0].title)), small(due[0].subject), button("Open", () => go(assignment(source, due[0].id)), "primary")) : card(h("h2", {}, "Nothing due"), h("p", { class: "muted" }, "A good time for a short practice set."), button("Practise", () => toTab("practice"), "primary")));
    return some([h("div", { class: "hero" }, h("p", {}, some([d.className, d.term]).join(", ")), top),
      h("div", { class: "shortcuts" }, shortcut("papers", "Assignments", () => go(assignments(source))), shortcut("results", "Results", () => go(results(source))), shortcut("calendar", "Timetable", () => go(timetable(source))), shortcut("file", "Materials", () => go(materials(source)))),
      stats(d.attendance?.rate !== null && d.attendance?.rate !== undefined && stat("Attendance", score(d.attendance.rate) + "%"), latest && stat("Latest average", latest.average === null ? "–" : score(latest.average) + "%"), stat("To hand in", due.length)),
      section("Today", lessons.length ? list(lessons.map(lessonRow)) : small(d.timetable?.lessons.length ? "No lessons today." : "Your timetable isn't out yet.")),
      events.length > 0 && section("Coming up", list(events.map(e => row({ icon: "calendar", title: e.title, text: e.detail || null, end: day(e.startsOn) }))))]);
  });
  return { title: greeting() + (me.linked.find(s => s.studentId === source.id) ? ", " + me.linked.find(s => s.studentId === source.id)!.fullName.split(" ")[0] : ""), el: data.el, show: () => void data.load() };
}

/* ---------- Learn ---------- */
export function learn(): View {
  const source = me.place.id ? ownRecord(me.place.id) : null, notes = live<NotesIndex>("notes:index", d => list(d.subjects.map(s => row({ icon: "book", title: s.name, text: many(s.topics, "topic"), onclick: () => go(notesPage(s.slug, s.name)) }))));
  const school = source ? h("div", {}) : null, saved = h("div", {});
  if (source && school) add(school, [section("From your school", list([row({ icon: "papers", title: "Assignments", onclick: () => go(assignments(source)) }), row({ icon: "file", title: "Learning materials", onclick: () => go(materials(source)) }), row({ icon: "calendar", title: "Timetable", onclick: () => go(timetable(source)) }), row({ icon: "teach", title: "My courses", text: "Subjects and course registration", onclick: () => go(courses(source)) })]))]);
  return { title: "Learn", el: h("div", { class: "stack" }, school, saved, section("Study notes", h("p", { class: "help" }, "These work with no internet."), notes.el)), show: () => { void notes.load(); fill(saved, downloads().length ? section("On this phone", list([row({ icon: "file", title: "Downloaded files", text: many(downloads().length, "file"), onclick: () => go(files()) })])) : null); } };
}
function files(): View {
  const el = h("div", { class: "stack" }), draw = () => fill(el, downloads().length ? list(downloads().map(d => h("details", { class: "more" }, h("summary", {}, d.name), h("div", {}, small("Saved " + ago(d.at)), h("div", { class: "buttons" }, button("Open", () => showFile(d), "primary"), button("Remove", e => void act(e, async () => { await removeDownload(d); draw(); }))))))) : empty("file", "No files yet", "Files you open from your school are kept here."));
  return { title: "Downloaded files", el, show: draw };
}
function notesPage(slug: string, name: string): View {
  const search = input({ type: "search", placeholder: "Find a topic", "aria-label": "Find a topic" }), found = h("div", { class: "stack" });
  const data = live<Notes>("notes:" + slug, d => { const draw = () => { const words = search.value.trim().toLowerCase(), sections = d.sections.map(s => ({ ...s, topics: s.topics.filter(t => !words || t.title.toLowerCase().includes(words)) })).filter(s => s.topics.length); fill(found, sections.length ? sections.map(s => section(s.title, list(s.topics.map(t => row({ title: t.title, onclick: () => go(topicPage(d.subject, t)) }))))) : empty("search", "No topic matches", "Try fewer letters.")); }; search.oninput = draw; draw(); return [d.review === "draft" ? h("p", { class: "help" }, "Draft notes, awaiting teacher review.") : null, search, found].filter(n => n !== null); });
  return { title: name, el: data.el, show: () => void data.load() };
}
function topicPage(subject: string, t: Topic): View {
  const pairs = (title: string, items: [string, string][], look = "") => items.length ? section(title, h("div", { class: "card " + look }, h("dl", {}, items.map(([a, b]) => h("div", {}, h("dt", {}, a), rich("dd", b)))))) : null, points = (title: string, items: string[]) => items.length ? section(title, card(h("ul", {}, items.map(x => rich("li", x))))) : null;
  const has = practice.topics(subject).some(([name]) => name === t.title);
  return { title: t.title, el: h("div", { class: "stack topic" }, t.summary ? rich("p", t.summary) : null, points("Know by heart", t.points), pairs("Formulas", t.formulas, "formula"), pairs("Laws and principles", t.laws), pairs("Definitions", t.definitions), pairs("Dates", t.dates), points("Common mistakes", t.mistakes),
    practice.subjects().some(([s]) => s === subject) ? button(has ? "Practise this topic" : "Practise " + subject, () => go(setup(subject, has ? t.title : "")), "primary") : null) };
}

/* ---------- the school record ---------- */
function lessonsOn(d: StudentRecord, on: number) { const periods = new Map((d.timetable?.periods || []).map(p => [p.id, p])); return (d.timetable?.lessons || []).filter(l => l.weekday === on && periods.has(l.periodId)).map(l => ({ ...l, period: periods.get(l.periodId)! })).sort((a, b) => a.period.position - b.period.position); }
const lessonRow = (l: ReturnType<typeof lessonsOn>[number]) => row({ icon: "clock", title: l.subject, text: some([l.teacher, l.room]).join(", ") || null, end: h("span", { class: "muted" }, `${l.period.starts}–${l.period.ends}`) });
export function timetable(source: Source): View {
  let on = Math.min(5, Math.max(1, weekday()));
  return part("Timetable", source, d => {
    if (!d.timetable?.lessons.length) return [empty("calendar", "No timetable yet", "It shows here when the school publishes it.")];
    const box = h("div", {}), draw = () => { const l = lessonsOn(d, on); fill(box, l.length ? list(l.map(lessonRow)) : empty("calendar", "No lessons", "Nothing on " + DAYS[on] + ".")); }; draw();
    return [choices("Day", [1, 2, 3, 4, 5].map((n): [number, string] => [n, DAYS[n].slice(0, 3)]), on, v => { on = v; draw(); }), box, d.calendar.length > 0 && section("School calendar", list(d.calendar.map(e => row({ title: e.title, text: e.detail || null, end: day(e.startsOn) }))))];
  });
}
const MARK: Record<string, Tone> = { present: "good", late: "warn", absent: "bad", excused: "info" };
export const attendance = (source: Source) => part("Attendance", source, d => {
  const a = d.attendance; if (!a?.days) return [empty("calendar", "Nothing recorded yet", "Attendance shows here once the register has been taken this term.")];
  return [stats(stat("Attendance", a.rate === null ? "–" : score(a.rate) + "%"), stat("Present", a.present), stat("Absent", a.absent), stat("Late", a.late)), section("Recent days", list(a.recent.map(r => row({ title: day(r.date), text: r.note || null, end: tag(r.status[0].toUpperCase() + r.status.slice(1), MARK[r.status] || "plain") }))))];
});
export const results = (source: Source) => source.child ? childResults(source) : part("Results", source, d => termList(source, d.terms || []));
const termList = (source: Source, terms: NonNullable<StudentRecord["terms"]>) => { const scored = terms.filter(t => t.average !== null); return [terms.length ? list(terms.map(t => row({ icon: "results", title: t.name, text: some([t.className, t.positionText && `${t.positionText} of ${t.classSize}`]).join(", "), end: t.average === null ? "–" : score(t.average) + "%", onclick: () => go(reportCard(source, t.termId, t.name)) }))) : empty("results", "No results yet", "Report cards show here when the school publishes them."), scored.length > 1 && section("Average each term", card(...[...scored].reverse().map(t => measure(t.name, t.average!, score(t.average) + "%"))))]; };
function childResults(source: Source): View { const data = live<{ terms: NonNullable<StudentRecord["terms"]> }>("/guardian/children/" + source.id, d => some(termList(source, d.terms))); return { title: "Results", el: data.el, show: () => void data.load() }; }
function reportCard(source: Source, term: string, name: string): View {
  const data = live<ReportCard>(source.cards + term, c => some([
    stats(stat("Average", c.overall.average === null ? "–" : score(c.overall.average) + "%"), stat("Position", c.overall.positionText || "–", c.overall.positionText ? "of " + c.classSize : ""), stat("Subjects", c.overall.offered)),
    h("div", { class: "list" }, c.subjects.map(s => h("details", { class: "more" }, h("summary", {}, s.name + " ", h("strong", { class: "num" }, score(s.total)), " ", s.grade ? tag(s.grade, (s.total ?? 0) >= 50 ? "good" : "warn") : null), h("div", {}, h("dl", {}, c.components.map(x => h("div", {}, `${x.name}: ${s.components[x.id] ?? "–"} of ${x.maxScore}`))), small(some([s.remark, s.positionText && "Position: " + s.positionText, s.classAverage !== null && "Class average: " + score(s.classAverage)]).join(". ")))))),
    c.comments?.formComment && section("Class teacher", card(h("p", {}, c.comments.formComment))), c.comments?.principalComment && section(c.headTitle, card(h("p", {}, c.comments.principalComment))),
    button("Share a summary", e => void act(e, () => phone.shareText(name, `${name}\n${c.class}\n` + c.subjects.map(s => `${s.name}: ${score(s.total)} ${s.grade}`).join("\n") + `\nAverage: ${score(c.overall.average)}%`)), "plain", "share"), h("p", { class: "help" }, "The school's official report card, with its verification code, is on the GradePath website.")]));
  return { title: name, el: data.el, show: () => void data.load() };
}
export const fees = (source: Source) => part("School fees", source, d => !d.fees?.invoices.length ? [empty("money", "No fees to show", "Invoices from the school show here.")] : [stats(stat("Left to pay", naira(d.fees.balance))), list(d.fees.invoices.map(f => row({ icon: "money", title: f.term, text: `${f.number}. ${naira(f.paid)} paid of ${naira(f.total)}` + (f.dueOn ? `. Due ${day(f.dueOn)}` : ""), end: f.balance ? naira(f.balance) : tag("Paid", "good") }))), h("p", { class: "help" }, "Pay in the way your school has told you. This app doesn't take payments.")]);
const fileRow = (source: Source, f: FileInfo) => row({ icon: "file", title: f.name, text: f.size ? (f.size < 100_000 ? Math.max(1, Math.round(f.size / 1000)) + " KB" : (f.size / 1_000_000).toFixed(1) + " MB") : null, end: downloaded(f.id) ? tag("On phone", "good") : null, onclick: e => void act(e, () => openFile(source.files, f)) });
export const materials = (source: Source) => part("Learning materials", source, d => !d.resources.length ? [empty("file", "Nothing shared yet", "Files and links from teachers show here.")] : [...new Set(d.resources.map(r => r.subject))].map(subject => section(subject, list(d.resources.filter(r => r.subject === subject).flatMap(r => [r.url && webLink(r.url) ? row({ icon: "link", title: r.title, text: r.detail || new URL(r.url).host, onclick: () => void phone.openWeb(webLink(r.url)) }) : row({ title: r.title, text: r.detail || null }), ...r.files.map(f => fileRow(source, f))])))));

/* ---------- assignments ---------- */
export const assignments = (source: Source) => part("Assignments", source, d => {
  const line = (a: Assignment) => { const draft = !source.child && readDraft(source.id, a.id); return row({ icon: "papers", title: a.title, text: `${a.subject}. ` + (a.submission ? `Handed in ${ago(a.submission.submittedAt)}` : a.open ? `Due ${when(a.dueAt)}` : "Closed"), end: draft && draft.sending ? tag("Waiting to send", "warn") : a.submission?.score !== null && a.submission ? `${score(a.submission.score)}/${a.maxScore}` : a.submission ? tag(a.submission.late ? "Late" : "Handed in", a.submission.late ? "warn" : "good") : a.open ? tag(a.dueAt < Date.now() ? "Overdue" : until(a.dueAt), a.dueAt < Date.now() + 86_400_000 ? "warn" : "plain") : tag("Missed", "bad"), onclick: () => go(assignment(source, a.id)) }); };
  const todo = d.assignments.filter(a => a.open && !a.submission).sort((a, b) => a.dueAt - b.dueAt), rest = d.assignments.filter(a => !todo.includes(a));
  return d.assignments.length ? [todo.length > 0 && section("To do", list(todo.map(line))), rest.length > 0 && section("Handed in and past", list(rest.map(line)))] : [empty("papers", "No assignments", "Work your teachers set shows here.")];
});
export function assignment(source: Source, id: string): View {
  return part("Assignment", source, (d, reload) => {
    const a = d.assignments.find(x => x.id === id); if (!a) return [empty("papers", "Not found", "This assignment is no longer available.")];
    const s = a.submission, marked = s !== null && s.score !== null;
    return [card(h("h2", {}, a.title), small(`${a.subject}. Out of ${a.maxScore}. ${a.open ? "Due" : "Was due"} ${when(a.dueAt)}.`), a.instructions ? h("p", { class: "prewrap" }, a.instructions) : null), a.files.length > 0 && section("Files", list(a.files.map(f => fileRow(source, f)))),
      s && section(marked ? "Your mark" : "Handed in", card(marked ? h("p", { class: "big-score" }, score(s.score), small(" / " + a.maxScore)) : null, small(`Sent ${when(s.submittedAt)}${s.late ? ", late" : ""}`), s.answer ? h("p", { class: "prewrap" }, s.answer) : null, s.feedback ? note("info", h("p", { class: "prewrap" }, s.feedback)) : null), s.files.length ? list(s.files.map(f => fileRow(source, f))) : null),
      !source.child && a.open && !marked && answerForm(source, a, reload)];
  });
}
function answerForm(source: Source, a: Assignment, reload: () => Promise<void>) { const box = h("div", {}), draw = (): void => fill(box, answer(source, a, reload, draw)); draw(); return box; }
function answer(source: Source, a: Assignment, reload: () => Promise<void>, redraw: () => void) {
  const blank = (): Draft => ({ student: source.id, assignment: a.id, title: a.title, answer: "", file: null, sending: false, problem: "" });
  let d = readDraft(source.id, a.id) || { ...blank(), answer: a.submission?.answer || "" };
  const words = textarea({ rows: 6, maxlength: 20000, oninput: () => { d = { ...d, answer: words.value, sending: false }; writeDraft(d); } }, d.answer), attached = h("div", {}), pick = h("input", { type: "file", accept: "application/pdf,image/jpeg,image/png", hidden: true, onchange: () => void act(null, async () => { const f = pick.files?.[0]; pick.value = ""; if (f) await attach(await phone.readUpload(f)); }) });
  const attach = async (f: { name: string; data: string } | null) => { if (!f) return; if (d.file) await phone.dropFile(d.file.path); const path = phone.filePath(owner(), "draft-" + a.id, f.name); await phone.keepFile(path, f.data); d = { ...d, file: { name: f.name, path }, sending: false }; writeDraft(d); draw(); };
  const draw = () => fill(attached, d.file ? list([row({ icon: "file", title: d.file.name, text: "Attached", end: button("Remove", () => void (async () => { await phone.dropFile(d.file!.path); d = { ...d, file: null }; writeDraft(d); draw(); })(), "quiet") })]) : h("div", { class: "buttons" }, phone.native ? button("Take a photo", e => void act(e, async () => attach(await phone.takePhoto())), "plain", "camera") : null, button("Choose a file", () => pick.click(), "plain", "file")));
  draw();
  return section(a.submission ? "Change your work" : "Your work", d.sending ? note("warn", h("p", {}, "This is waiting for a connection. It will be handed in by itself."), button("Send now", e => void act(e, async () => { await sendDraft(d); await reload(); }, "Handed in"))) : d.problem ? note("bad", h("p", {}, d.problem), h("p", {}, "Your work is still here.")) : null,
    form([field("Answer", words, "Saved on this phone as you type."), pick, attached, h("p", { class: "help" }, "One PDF or photo, up to 2 MB.")], a.submission ? "Send again" : "Hand in", async () => {
      if (!d.answer.trim() && !d.file) throw new Error("Write an answer or attach a file.");
      writeDraft({ ...d, problem: "" });
      try { await sendDraft(d); toast("Handed in", "good"); await reload(); }
      catch (error) { if ((error as ApiError).status !== 0) throw error; d = { ...d, sending: true, problem: "" }; writeDraft(d); toast("No connection. Your work is kept and will be handed in when it returns."); redraw(); }
    }), readDraft(source.id, a.id) && !d.sending ? button("Clear this draft", e => void act(e, async () => { await dropDraft(d); d = blank(); words.value = a.submission?.answer || ""; draw(); }), "quiet") : null);
}

/* ---------- courses ---------- */
function courses(source: Source): View {
  const data = live<Courses>(`/student/${source.id}/courses`, (d, reload) => {
    const r = d.registration; if (!r) return subjects(source);
    const chosen = new Set(r.courses.filter(c => c.registered).map(c => c.offeringId)), total = h("strong", { class: "num" }), count = () => { total.textContent = many(r.courses.filter(c => chosen.has(c.offeringId)).reduce((n, c) => n + c.units, 0), "unit"); }; count();
    return some<HTMLElement>([r.window ? note(r.open ? "info" : "plain", h("p", {}, r.open ? `Registration is open until ${day(r.window.closesOn)}.` : `Registration: ${day(r.window.opensOn)} to ${day(r.window.closesOn)}.`)) : null,
      r.courses.length ? list(r.courses.map(c => h("label", { class: "row" }, h("span", { class: "row-main" }, h("span", { class: "row-title" }, `${c.code}: ${c.title}`), h("span", { class: "row-text" }, some([many(c.units, "unit"), c.compulsory && "compulsory", c.carryOver && "carry-over"]).join(", "))), h("input", { type: "checkbox", checked: c.registered, disabled: !r.open || c.fixed, onchange: (e: Event) => { (e.target as HTMLInputElement).checked ? chosen.add(c.offeringId) : chosen.delete(c.offeringId); count(); } })))) : empty("teach", "No courses listed", "Your school hasn't opened courses for this term."),
      r.courses.length ? h("p", {}, "Total: ", total) : null, r.open && r.courses.length ? button("Save my courses", e => void act(e, async () => { await api(`/student/${source.id}/courses`, { method: "POST", body: { offeringIds: [...chosen] } }); await reload(); }, "Saved"), "primary") : null]);
  });
  /* A school without programmes has fixed subjects, chosen by the school. */
  const plain = part("My courses", source, d => [subjectsFrom(d)]), box = h("div", {}, data.el);
  const show = async () => { try { await api(`/student/${source.id}/courses`); await data.load(); } catch (error) { if ((error as ApiError).status === 403) { fill(box, plain.el); plain.show!(); } else await data.load(); } };
  return { title: "My courses", el: box, show: () => void show() };
}
const subjectsFrom = (d: StudentRecord) => { const names = [...new Set([...(d.timetable?.lessons || []).map(l => l.subject), ...d.assignments.map(a => a.subject), ...d.resources.map(r => r.subject)])].sort(); return names.length ? section("Your subjects", list(names.map(n => row({ icon: "book", title: n }))), h("p", { class: "help" }, "Your school chooses your subjects. Ask the school office about a change.")) : empty("teach", "No subjects yet", "They show here once your timetable or work is set."); };
function subjects(source: Source) { const box = h("div", {}); const v = part("", source, d => [subjectsFrom(d)]); box.append(v.el); v.show!(); return box; }

/* ---------- linking a school ---------- */
export function linkSchool(): View {
  const code = input({ autocomplete: "off", autocapitalize: "characters", spellcheck: "false" });
  return { title: "Link your school", el: h("div", { class: "stack" }, h("p", {}, "Your school gives each student a code. Enter yours to see your own record."), form([field("Student code", code)], "Link my record", async () => {
    if (!code.value.trim()) throw new Error("Enter the code from your school."); await api("/student/link", { method: "POST", body: { code: code.value.trim() } }); await refreshPlaces(); toast("Your school is linked", "good"); const place = me.places.find(p => p.kind === "student" && p.id); if (place) choosePlace(place); else start();
  })) };
}
