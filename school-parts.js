/* Pieces shared by the school app and the student and parent pages: a timetable grid, a list of dates and a conversation. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, when, date, tag, table } = K;
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const eventList = events => events.length ? h("ul", { className: "ws-list" }, events.map(e => h("li", {}, h("strong", {}, e.title), " ", tag(e.kind), h("span", { className: "help" }, date(e.startsOn) + (e.endsOn !== e.startsOn ? " to " + date(e.endsOn) : "") + (e.className ? " · " + e.className : ""))))) : h("p", { className: "empty" }, "No dates coming up.");
  function grid(periods, lessons, cell) {
    const last = Math.max(5, ...lessons.map(l => l.weekday));
    return table([["Period", p => h("span", {}, p.label, h("span", { className: "help ws-block" }, p.starts + "–" + p.ends))], ...DAYS.slice(0, last).map((d, i) => [d, p => p.isBreak ? h("span", { className: "help" }, "Break") : lessons.filter(l => l.weekday === i + 1 && l.periodId === p.id).map(cell)])], periods, { caption: "Timetable", empty: "No school day set up yet." });
  }
  const conversation = messages => messages.length ? h("ol", { className: "ws-chat" }, messages.map(m => h("li", { className: m.fromSchool ? "school" : "" }, h("span", { className: "help" }, m.sender + " · " + when(m.createdAt)), h("p", {}, m.body)))) : h("p", { className: "empty" }, "No messages yet.");
  window.GradePathSchoolParts = { DAYS, grid, eventList, conversation };
})();
