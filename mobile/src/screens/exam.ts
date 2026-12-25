/* A school's JAMB mock, which students write on their own phones. The server keeps the clock and marks it.
   This is not a supervised exam: a phone can't stop someone opening another app, and the first page says so.
   A CBT centre's exam is written on the centre's computers. The app shows it but can't sit it, and the server refuses it too. */
import { api, back, go, live, me, owner, page, store, swapView, type View } from "../app.ts";
import * as phone from "../native.ts";
import { ExamSheet, lateAnswers, resend, waitingKey, type Send } from "../exam-sheet.ts";
import type { ExamQuestion, Finished, MockInfo, Paper, Saved, StudentRecord } from "../types.ts";
import { act, ask, button, card, clock, empty, fill, h, icon, iconButton, list, many, measure, note, rich, row, said, section, sheet, small, stat, stats, tag, toast, when } from "../ui.ts";

const at = (student: string, mock: string) => `/student/${student}/jamb/${mock}`;
const sender = (student: string, mock: string): Send => (answers, submit) => api<Saved | Finished>(at(student, mock), { method: "POST", body: { answers, submit }, timeout: 25_000 });
let sitting = "";
export const sendExams = () => owner() ? resend(store, owner(), w => sender(w.student, w.mock), key => key === sitting) : Promise.resolve(0);

export function mockRow(student: string, m: MockInfo) {
  const waiting = store.getItem(waitingKey(owner(), student, m.id)) !== null;
  const [text, mark] = m.done ? [`${when(m.opensAt)}`, m.score === null ? tag("Handed in", "good") : `${m.score}/${m.max}`] : m.writing ? ["You've started. Go on with it.", tag("Writing", "warn")] : m.phase === "open" ? [`Start by ${when(m.closesAt)}. ${m.minutes} minutes.`, tag("Open", "good")] : m.phase === "coming" ? [`Opens ${when(m.opensAt)}. ${m.minutes} minutes.`, tag("Coming")] : ["You didn't take this one.", tag("Closed")];
  return row({ icon: "exam", title: m.title, text: waiting ? "Answers are waiting to be sent." : text, end: mark, onclick: () => go(mockPage(student, m)) });
}
export function mockPage(student: string, m: MockInfo): View {
  if (m.done) return resultPage(student, m);
  const start = button(m.writing ? "Go on with the mock" : "Start the mock", e => void act(e, async () => {
    if (!m.writing && !await ask("Start now?", `The clock starts straight away and runs for ${m.minutes} minutes, even if you leave the app or lose your connection.`, "Start")) return;
    const paper = await api<Paper | Finished>(at(student, m.id), { method: "POST", body: { start: true } });
    if (paper.finished) { swapView(resultPage(student, m, paper)); return; }
    swapView(sit(student, m, paper));
  }), "primary");
  const can = m.writing || m.phase === "open";
  return page(m.title, stats(stat("Time", many(m.minutes, "minute")), stat(m.phase === "coming" ? "Opens" : "Start by", when(m.phase === "coming" ? m.opensAt : m.closesAt))),
    card(h("h2", {}, "Before you start"), h("ul", {}, ["The clock is GradePath's. It keeps running if you close the app.", "Every answer is kept on this phone at once and sent as you go.", "If your connection drops, keep going. Your answers are sent when it returns.", "Answers must reach GradePath before time runs out to count, so reconnect before the end.", "When time is up, the mock is handed in for you."].map(t => h("li", {}, t)))),
    note("info", h("p", {}, "This is practice for the real exam. A phone can't supervise you the way a CBT centre does, so your school may treat the score as practice only.")),
    !phone.online() && can ? note("warn", h("p", {}, "You need a connection to start.")) : null, can ? start : empty("clock", m.phase === "coming" ? "Not open yet" : "This mock has closed", m.phase === "coming" ? "Come back " + when(m.opensAt) + "." : "Ask your school if there will be another."));
}

const letter = (i: number) => String.fromCharCode(65 + i);
const figure = (q: ExamQuestion) => q.image?.src?.startsWith("data:image/") ? h("img", { class: "figure", src: q.image.src, alt: q.image.alt || "Diagram for this question" }) : null;
const passage = (q: ExamQuestion) => q.passage ? h("details", { class: "more passage", open: true }, h("summary", {}, "Passage"), h("div", {}, rich("p", typeof q.passage === "string" ? q.passage : q.passage.text || ""))) : null;

function sit(student: string, m: MockInfo, paper: Paper): View {
  const key = waitingKey(owner(), student, m.id), exam = new ExamSheet({ paper, store, key, send: sender(student, m.id), about: { student, mock: m.id, title: m.title } });
  const questions = paper.subjects.flatMap(s => s.questions.map((q, i) => ({ ...q, subject: s.name, n: i + 1, of: s.questions.length }))), flagsKey = key.replace(/^exam:/, "exam-flags:"), flags = new Set(store.read<string[]>(flagsKey, []));
  let at = 0, timer: ReturnType<typeof setInterval> | undefined, soon: ReturnType<typeof setTimeout> | undefined, last = Date.now(), over = false, ending = false, problem = "", off = () => {};
  const left = h("span", { class: "timer", role: "timer", "aria-label": "Time left" }), sync = h("div", { class: "sync", role: "status" }), body = h("div", { class: "paper-body" }), foot = h("div", { class: "paper-foot" }), place = small(), end = h("div", { class: "bar-end" });
  const el = h("div", { class: "paper" }, h("div", { class: "paper-top" }, iconButton("back", "Leave the mock", () => void back()), h("div", {}, h("strong", {}, m.title), place), left, end), sync, body, foot);
  const say = () => {
    const n = exam.unsent, text = n ? `${many(n, "answer")} kept on this phone, ${phone.online() ? "sending" : "waiting for a connection"}` : problem || "All answers saved"; const state = n || problem ? "wait" : "ok";
    if (sync.textContent !== text) { sync.dataset.state = state; fill(sync, icon(state === "ok" ? "success" : phone.online() ? "clock" : "offline", 18), h("span", {}, text)); }
  };
  const finished = (r: Finished) => { if (over) return; over = true; stop(); store.removeItem(flagsKey); swapView(resultPage(student, m, r)); };
  const push = async (submit = false) => {
    last = Date.now();
    try { const r = await exam.push(submit); problem = ""; if (r?.finished) finished(r); return r; }
    catch (error) { problem = (error as { status?: number }).status === 0 ? "" : said(error); if (submit) throw error; return null; } finally { say(); }
  };
  const choose = (id: string, i: number) => {
    if (over || exam.left <= 0) return;
    exam.choose(id, i); say(); draw(); body.querySelectorAll<HTMLElement>(".option")[i]?.focus({ preventScroll: true });
    clearTimeout(soon); soon = setTimeout(() => void push(), exam.left < 15_000 ? 0 : 900);
  };
  const submit = async () => {
    const blank = questions.filter(q => exam.answers[q.id] === undefined).length;
    if (!await ask("Hand in your mock?", (blank ? many(blank, "question") + (blank === 1 ? " has" : " have") + " no answer. " : "") + "You can't change it afterwards.", "Hand in", { no: "Keep working" }) || over) return;
    ending = true; draw();
    try { await push(true); } catch (error) { toast((error as { status?: number }).status === 0 ? "No connection. Your answers are safe on this phone. Reconnect and hand in again before time runs out." : said(error), "bad"); } finally { ending = false; if (!over) draw(); }
  };
  const grid = () => sheet("Questions", close => paper.subjects.map(s => h("div", { class: "section" }, h("h3", {}, s.name), h("div", { class: "numbers" }, s.questions.map((q, i) => { const n = questions.findIndex(x => x.id === q.id), done = exam.answers[q.id] !== undefined, flagged = flags.has(q.id); return h("button", { type: "button", class: (done ? "done " : "") + (flagged ? "flagged" : ""), "aria-current": n === at ? "true" : undefined, "aria-label": `${s.name} question ${i + 1}, ${done ? "answered" : "not answered"}${flagged ? ", marked to come back to" : ""}`, onclick: () => { close(); at = n; draw(true); } }, String(i + 1)); })))).concat(h("div", { class: "stack" }, small("Filled: answered. Amber dot: marked to come back to."), button("Hand in", () => { close(); void submit(); }, "primary"))));
  const draw = (focus = false) => {
    const q = questions[at], flagged = flags.has(q.id), final = at === questions.length - 1;
    place.textContent = `${q.subject}, ${q.n} of ${q.of}`;
    fill(end, iconButton("flag", flagged ? "Remove the mark" : "Mark to come back to", () => { flags.has(q.id) ? flags.delete(q.id) : flags.add(q.id); store.write(flagsKey, [...flags]); draw(); }, { "aria-pressed": String(flagged), style: flagged ? "color:var(--amber-400)" : undefined }));
    fill(body, h("section", { class: "question", tabIndex: -1 }, passage(q), rich("p", q.stem, { class: "stem" }), figure(q), h("div", { class: "options", role: "radiogroup", "aria-label": "Answers" }, q.options.map((o, i) => h("button", { type: "button", class: "option", role: "radio", "aria-checked": String(exam.answers[q.id] === i), onclick: () => choose(q.id, i) }, h("span", { class: "letter", "aria-hidden": "true" }, letter(i)), rich("span", o))))));
    const previous = button("Previous", () => { at--; draw(true); }), next = final ? button("Hand in", () => void submit(), "primary") : button("Next", () => { at++; draw(true); }, "primary");
    previous.disabled = at === 0; next.disabled = ending;
    fill(foot, previous, h("button", { type: "button", class: "btn square", "aria-label": "All questions", onclick: grid }, icon("grid", 22)), next);
    if (focus) { body.scrollTop = 0; body.querySelector<HTMLElement>(".question")?.focus({ preventScroll: true }); }
  };
  const tick = () => {
    const ms = exam.left; left.textContent = clock(ms); left.dataset.low = String(ms < 300_000); say();
    if (over || ending) return;
    if (ms === 0) { ending = true; push(true).catch(() => { problem = "Time is up. Your answers are kept and will be sent when the connection returns."; say(); }).finally(() => setTimeout(() => { ending = false; }, 5000)); }
    else if (Date.now() - last > (exam.unsent ? 8000 : 25_000) && phone.online()) void push();
  };
  const stop = () => { clearInterval(timer); clearTimeout(soon); off(); sitting = ""; };
  return { title: m.title, el, bare: true,
    show: () => { stop(); sitting = key; off = phone.onNetwork(on => { say(); if (on) void push(); }); timer = setInterval(tick, 1000); draw(true); tick(); if (exam.unsent) void push(); }, hide: () => { if (!over && exam.unsent) void push(); stop(); },
    leaving: async () => over || ask("Leave the mock?", "The clock keeps running. You can come back and go on until time is up.", "Leave", { no: "Stay" }) };
}

export function resultPage(student: string, m: MockInfo, known?: Finished): View {
  const draw = (r: Finished) => {
    const late = lateAnswers(store, waitingKey(owner(), student, m.id));
    return [card(h("p", { class: "eyebrow" }, "Handed in"), h("p", { class: "big-score" }, String(r.score ?? "–"), small(" / " + (r.maxScore ?? ""))), r.questions ? small(`${r.answered} of ${r.questions} questions answered`) : null),
      late ? note("warn", h("p", {}, `${many(late, "answer")} from this phone reached GradePath after time ran out and could not be counted. Tell your teacher if your connection failed.`)) : null,
      r.full === false ? note("info", h("p", {}, "This paper had fewer questions than the real exam, so compare scores with care.")) : null,
      r.subjects?.length ? section("By subject", card(...r.subjects.map(s => measure(s.name, s.total ? s.correct / s.total * 100 : 0, `${s.score} (${s.correct} of ${s.total})`)))) : null,
      r.review ? section("Go over your answers", ...r.review.map(s => h("div", { class: "section" }, h("h3", {}, s.name), h("div", { class: "list" }, s.questions.map((q, i) => h("details", { class: "more" }, h("summary", {}, `${i + 1}. `, q.given === q.answer ? tag("Right", "good") : q.given === null ? tag("Not answered") : tag("Wrong", "bad")), h("div", {}, passage(q), rich("p", q.stem, { class: "stem" }), figure(q), h("div", { class: "options" }, q.options.map((o, n) => h("div", { class: "option" + (n === q.answer ? " right" : n === q.given ? " wrong" : "") }, h("span", { class: "letter" }, letter(n)), rich("span", o), n === q.answer ? tag("Right answer", "good") : n === q.given ? tag("Your answer", "bad") : null))), q.explanation ? rich("p", q.explanation) : null)))))))
        : r.answersFrom ? note("info", h("p", {}, `Answers and explanations open ${when(r.answersFrom)}, once everyone has finished.`)) : null].filter(n => n !== null);
  };
  if (known && !known.answersFrom) return page(m.title, ...draw(known));
  const data = live<Finished>(at(student, m.id), draw);
  if (known) data.el.replaceChildren(...draw(known));
  return { title: m.title, el: data.el, show: () => void data.load() };
}

/* The Exams tab. */
export function exams(): View {
  if (!me.place.id) return page("Exams", empty("exam", "No school linked", "Mocks and exam dates from your school show here. Ask your school for a student code, then enter it under Profile."), note("info", h("p", {}, "You can still time yourself. Choose a set under Practice and pick a time.")));
  const id = me.place.id, data = live<StudentRecord>("/student/" + id, d => {
    const mocks = d.jamb?.mocks || [], open = mocks.filter(m => !m.done && (m.writing || m.phase === "open")), coming = mocks.filter(m => !m.done && !m.writing && m.phase === "coming"), past = mocks.filter(m => m.done || (m.phase === "closed" && !m.writing)), dates = d.calendar.filter(e => e.kind === "exam");
    return [open.length ? section("Open now", list(open.map(m => mockRow(id, m)))) : null, coming.length ? section("Coming up", list(coming.map(m => mockRow(id, m)))) : null,
      dates.length ? section("Exam dates", list(dates.map(e => row({ icon: "calendar", title: e.title, text: e.detail || null, end: when(Date.parse(e.startsOn + "T12:00:00+01:00")).split(",").slice(0, 2).join(",") })))) : null,
      past.length ? section("Past mocks", list(past.map(m => mockRow(id, m)))) : null, !mocks.length && !dates.length ? empty("exam", "Nothing scheduled", "Your school's mocks and exam dates will show here.") : null,
      d.jamb ? card(h("h2", {}, "Your JAMB plan"), small(`JAMB ${d.jamb.examYear}. Your school sets your subjects.`), h("div", { class: "tags" }, d.jamb.subjects.map(s => tag(s, "info"))), d.jamb.target ? small("Target: " + d.jamb.target + " of 400") : null) : null,
      note("plain", h("p", {}, "Exams at a CBT centre are written on the centre's computers, not in this app."))].filter(n => n !== null);
  });
  return { title: "Exams", el: data.el, show: () => { void sendExams().then(() => data.load()); } };
}
