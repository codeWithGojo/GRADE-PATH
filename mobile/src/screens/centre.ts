/* An invigilator's or manager's view of a CBT centre: who is expected, checking people in, starting and ending a sitting, and writing down what happened.
   Candidates never write here. Their exam runs on the centre's computers. */
import { api, live, go, me, type View } from "../app.ts";
import type { Sitting, SittingView } from "../types.ts";
import { act, ago, ask, button, card, choices, clock, empty, field, form, h, input, list, many, note, row, section, sheet, small, stat, stats, tag, textarea, toast, when, type Tone } from "../ui.ts";

const at = (path: string) => `/centres/${me.place.id}/${path}`, some = <T,>(l: (T | null | false | undefined)[]) => l.filter(n => n !== null && n !== false && n !== undefined) as T[];
const STATE: Record<string, [string, Tone]> = { scheduled: ["Not started", "plain"], running: ["Running", "good"], finished: ["Finished", "plain"], cancelled: ["Cancelled", "bad"] };
export function sittings(): View {
  const data = live<{ sessions: Sitting[] }>(at("sessions"), d => {
    const now = d.sessions.filter(s => ["scheduled", "running"].includes(s.status)).sort((a, b) => a.startsAt - b.startsAt), past = d.sessions.filter(s => !now.includes(s)), line = (s: Sitting) => row({ icon: "exam", title: s.title, text: `${when(s.startsAt)}, ${s.lab}. ${s.booked} of ${s.capacity} booked`, end: tag(...(STATE[s.status] || [s.status, "plain"])), onclick: () => go(sitting(s.id, s.title)) });
    return some([now.length ? list(now.map(line)) : empty("exam", "No sittings", "Sittings you are assigned to show here."), past.length > 0 && section("Past", list(past.map(line)))]);
  });
  return { title: "Sittings", el: data.el, show: () => void data.load() };
}
const PLACE: Record<string, [string, Tone]> = { reserved: ["Not paid", "warn"], confirmed: ["Expected", "plain"], checked_in: ["Checked in", "good"], completed: ["Finished", "good"], no_show: ["Didn't come", "bad"], cancelled: ["Cancelled", "bad"] };
function sitting(id: string, title: string): View {
  let words = "", timer: ReturnType<typeof setInterval> | undefined;
  const data = live<SittingView>(at("sessions/" + id), (d, reload) => {
    const s = d.session, move = (status: string, title: string, text: string, done: string) => (e: MouseEvent) => { const b = { currentTarget: e.currentTarget }; void ask(title, text, title.replace("?", "")).then(ok => { if (ok) void act(b, async () => { await api(at(`sessions/${id}/status`), { method: "POST", body: { status } }); await reload(); }, done); }); };
    const search = input({ type: "search", placeholder: "Name or reference", "aria-label": "Find a candidate", value: words }), people = h("div", {}), draw = () => { words = search.value; const w = words.trim().toLowerCase(), shown = d.bookings.filter(b => !w || b.fullName.toLowerCase().includes(w) || b.reference.toLowerCase().includes(w)); people.replaceChildren(shown.length ? list(shown.map(b => row({ icon: "user", title: `${b.seat}. ${b.fullName}`, text: some([b.reference, b.online && b.answered !== null && `${b.answered} of ${b.questions} answered`, b.leftMs !== null && b.leftMs > 0 && clock(b.leftMs) + " left"]).join(". "), end: b.verification !== "verified" && b.status === "confirmed" ? tag("Check ID", "warn") : tag(...(PLACE[b.status] || [b.status, "plain"])), onclick: () => candidate(id, b, reload) }))) : small("No candidate matches.")); }; search.oninput = draw; draw();
    const active = d.bookings.filter(b => b.status !== "cancelled");
    return some([h("div", { class: "tags" }, tag(...(STATE[s.status] || [s.status, "plain"])), tag(s.lab), tag(many(s.minutes, "minute"))), small(`${when(s.startsAt)} to ${when(s.endsAt)}`), stats(stat("Booked", active.length), stat("Checked in", active.filter(b => ["checked_in", "completed"].includes(b.status)).length), stat("Handed in", active.filter(b => b.submittedAt).length)),
      s.status === "scheduled" && button("Start the sitting", move("running", "Start the sitting?", "Checked-in candidates can begin on the centre's computers.", "The sitting is running"), "primary"), s.status === "running" && button("End the sitting", move("finished", "End the sitting?", "Everyone still writing is handed in now.", "The sitting has ended"), "danger"),
      section("Candidates", d.bookings.length > 6 ? search : null, people), section("Incidents", d.incidents.length ? list(d.incidents.map(i => row({ icon: "flag", title: i.detail, text: ago(i.at), end: tag(({ note: "Note", minor: "Minor", serious: "Serious" } as Record<string, string>)[i.severity] || i.severity, i.severity === "serious" ? "bad" : i.severity === "minor" ? "warn" : "plain") }))) : small("Nothing written down."), button("Write down an incident", () => incident(id, "", "", reload)))]);
  });
  return { title, el: data.el, show: () => { void data.load(); clearInterval(timer); timer = setInterval(() => void data.load(), 30_000); }, hide: () => clearInterval(timer) };
}
function candidate(id: string, b: SittingView["bookings"][number], reload: () => Promise<void>) {
  const send = (close: () => void, path: string, body: object, done: string) => (e: MouseEvent) => void act(e, async () => { await api(at(path), { method: "POST", body }); close(); await reload(); }, done);
  sheet(b.fullName, close => [card(small("Reference"), h("strong", { class: "selectable" }, b.reference), small(`Seat ${b.seat}` + (b.registrationNo ? `. Registration ${b.registrationNo}` : ""))),
    b.verification !== "verified" ? [note("warn", h("p", {}, "Check the candidate's photo ID against this name before you check them in.")), button("ID checked: it matches", send(close, "candidates/" + b.candidateId, { verification: "verified" }, "ID checked"), "primary")] : b.status === "confirmed" ? button("Check in", send(close, `bookings/${b.id}/check-in`, {}, "Checked in"), "primary") : note("good", h("p", {}, (PLACE[b.status] || [b.status])[0] + ".")),
    button("Write down an incident", () => { close(); incident(id, b.id, b.fullName, reload); })]);
}
function incident(id: string, bookingId: string, name: string, reload: () => Promise<void>) {
  let severity = "note"; const words = textarea({ rows: 4, maxlength: 1000 });
  sheet(name ? "Incident: " + name : "Incident", close => form([choices("How serious", [["note", "Note"], ["minor", "Minor"], ["serious", "Serious"]], severity, v => { severity = v; }), field("What happened?", words)], "Save", async () => { if (words.value.trim().length < 3) throw new Error("Describe what happened."); await api(at(`sessions/${id}/incidents`), { method: "POST", body: { severity, detail: words.value, ...(bookingId ? { bookingId } : {}) } }); toast("Written down", "good"); close(); await reload(); }));
}
