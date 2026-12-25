/* A parent or guardian: each child's record as the school shares it, school announcements, and messages with the school. */
import { api, choosePlace, go, live, me, refreshPlaces, type View } from "../app.ts";
import { childRecord } from "../records.ts";
import type { Children, ChildView, Message } from "../types.ts";
import { add, ago, button, card, empty, field, fill, form, h, input, list, note, row, score, section, small, textarea, toast } from "../ui.ts";
import { assignments, attendance, fees, materials, results, timetable } from "./student.ts";

const some = <T,>(list: (T | null | false | undefined | "")[]) => list.filter(n => n !== null && n !== false && n !== undefined && n !== "") as T[];
export function children(): View {
  const data = live<Children>("/guardian/children", d => some([d.children.length > 0 ? list(d.children.map(c => row({ icon: "user", title: c.fullName, text: some([c.school, c.className]).join(", "), onclick: () => go(child(c.studentId, c.fullName)) }))) : empty("people", "No children linked", "Ask your child's school for a parent code."),
    d.pending.length > 0 && note("info", h("p", {}, `Waiting for your agreement: ${d.pending.map(p => p.fullName).join(", ")}. Enter the school's code to agree.`)), button("Enter a parent code", () => go(accept()), d.children.length ? "plain" : "primary")]));
  return { title: "My children", el: data.el, show: () => void data.load() };
}
function child(id: string, name: string): View {
  const source = childRecord(id), data = live<ChildView>("/guardian/children/" + id, d => { const last = d.terms[0]; return some([small(some([d.school, d.className, d.term]).join(", ")), last?.average != null && card(small(last.name), h("p", { class: "big-score" }, score(last.average), small("% average")), last.positionText ? small(`${last.positionText} of ${last.classSize}`) : null),
    list([row({ icon: "results", title: "Results", onclick: () => go(results(source)) }), row({ icon: "approve", title: "Attendance", onclick: () => go(attendance(source)) }), row({ icon: "papers", title: "Assignments", onclick: () => go(assignments(source)) }), row({ icon: "calendar", title: "Timetable and calendar", onclick: () => go(timetable(source)) }), row({ icon: "file", title: "Learning materials", onclick: () => go(materials(source)) }), row({ icon: "money", title: "School fees", onclick: () => go(fees(source)) }), row({ icon: "talk", title: "Messages with the school", onclick: () => go(messages(`/guardian/children/${id}/messages`, name, false)) })]),
    d.exams.length > 0 && section("Exam scores", list(d.exams.map(e => row({ title: e.title, end: `${e.score}/${e.maxScore}` })))), d.announcements.length > 0 && section("From the school", ...d.announcements.map(a => card(h("h3", {}, a.title), h("p", { class: "prewrap" }, a.body), small(ago(a.createdAt)))))]); });
  return { title: name, el: data.el, show: () => void data.load() };
}
/* One conversation. The school side uses it too (school: true), with the guardian it is writing to. */
export function messages(path: string, title: string, school: boolean, send: object = {}): View {
  const words = textarea({ rows: 2, maxlength: 2000, "aria-label": "Message" }), thread = h("div", { class: "stack" });
  const data = live<{ messages: Message[] }>(path, d => { thread.replaceChildren(...(d.messages.length ? d.messages.map(m => h("div", { class: "bubble" + (m.fromSchool === school ? " mine" : "") }, h("p", { class: "prewrap" }, m.body), small(`${m.sender}, ${ago(m.createdAt)}`))) : [empty("talk", "No messages yet", school ? "Write to this family below." : "Write to the class teacher or school office below.")])); return thread; });
  return { title, el: h("div", { class: "stack" }, data.el, form([field("Write a message", words)], "Send", async () => { if (!words.value.trim()) throw new Error("Write a message first."); await api(path.split("?")[0], { method: "POST", body: { ...send, body: words.value } }); words.value = ""; toast("Sent", "good"); await data.load(); })), show: () => void data.load() };
}
/* The code first shows which school and children it is for. Nothing is linked until the parent agrees. */
export function accept(): View {
  const code = input({ autocomplete: "off", autocapitalize: "none", spellcheck: "false" }), el = h("div", { class: "stack" });
  add(el, [h("p", {}, "The school sends each parent a code by email or on paper."), form([field("Code", code)], "Continue", async () => {
    const token = code.value.trim(); if (!token) throw new Error("Enter the code from the school.");
    const p = await api<{ school: string; children: { fullName: string; relationship: string }[]; consentText: string; consentVersion: string }>("/guardian/preview", { method: "POST", body: { token } }), agree = h("input", { type: "checkbox" });
    fill(el, section(p.school, list(p.children.map(c => row({ icon: "user", title: c.fullName, text: c.relationship })))), form([h("label", { class: "row card" }, agree, h("span", { class: "row-main" }, p.consentText))], "Link my children", async () => {
      if (!agree.checked) throw new Error("Tick the box to agree first.");
      await api("/guardian/accept", { method: "POST", body: { token, consent: true, consentVersion: p.consentVersion } }); await refreshPlaces(); toast("Your children are linked", "good"); const place = me.places.find(p => p.kind === "parent"); if (place) choosePlace(place);
    }));
  })]);
  return { title: "Parent code", el };
}
