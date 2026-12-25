/* Draws the public demo dashboards from demo-data.js. Nothing here signs in, calls the server or saves study data. */
(function () {
  "use strict";
  const K = window.GradePathKit, h = K.h, C = window.GradePathCore, D = window.GradePathDemoData;
  const main = document.getElementById("main"), root = document.documentElement;
  const view = /\/demo\/parent\/?$/.test(location.pathname) ? "parent" : "student";
  const data = D.build();
  const fmt = (n, places = 1) => Number(n).toLocaleString("en-NG", { minimumFractionDigits: places, maximumFractionDigits: places });
  const shortDate = value => new Date(value + "T12:00:00").toLocaleDateString("en-NG", { day: "numeric", month: "short" });
  const daysAway = value => { const n = C.daysBetween(data.today, value); return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n > 0 ? "In " + n + " days" : n === -1 ? "Yesterday" : -n + " days ago"; };
  const change = (now, before, places = 1) => { const n = now - before; return (n >= 0 ? "Up " : "Down ") + fmt(Math.abs(n), places); };

  /* ---------- shared pieces ---------- */
  const card = (title, ...body) => { const id = "dm-" + title.toLowerCase().replace(/[^a-z]+/g, "-"); return h("section", { className: "card", "aria-labelledby": id }, h("div", { className: "section-head" }, h("h2", { id }, title)), ...body); };
  const withTools = (section, ...tools) => { section.querySelector(".section-head").append(h("div", { className: "dm-tools" }, ...tools)); return section; };
  const figures = list => h("dl", { className: "dm-figures" }, list.map(([label, value, unit, note]) => h("div", {}, h("dt", {}, label), h("dd", { className: "dm-value" }, value, unit ? h("small", {}, " " + unit) : null), h("dd", {}, note))));
  const tag = K.tag;

  function goal(label, value, target, max, note, unit = "") {
    const fill = h("i"), mark = h("b");
    fill.style.width = value / max * 100 + "%";
    mark.style.left = target / max * 100 + "%";
    const places = Number.isInteger(value) && Number.isInteger(target) ? 0 : max <= 5 ? 2 : 1;
    return h("div", { className: "dm-goal" }, h("div", { className: "dm-goal-head" }, h("strong", {}, label), h("span", { className: "num" }, fmt(value, places) + unit + " · target " + fmt(target, Number.isInteger(target) && max > 5 ? 0 : places) + unit)), h("div", { className: "dm-bar", "aria-hidden": "true" }, fill, mark), h("p", { className: "dm-help" }, note));
  }

  /* One line with a dashed target. Hover, touch or the arrow keys read each point; the table below has the same numbers. */
  function trend({ label, points, target, targetLabel, min, max, places = 0 }) {
    const NS = "http://www.w3.org/2000/svg", HEIGHT = 200, pad = { top: 26, right: 44, bottom: 28, left: 34 };
    const s = (name, attributes, text) => { const el = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v); if (text !== undefined) el.textContent = text; return el; };
    const svg = s("svg", { "aria-hidden": "true" }), tip = h("div", { className: "dm-tip", hidden: true });
    const summary = label + ": " + points.map(p => p.label + " " + fmt(p.value, places)).join(", ") + ". " + targetLabel + " " + fmt(target, places) + ".";
    const box = h("div", { className: "dm-chart", tabIndex: 0, role: "img", "aria-label": summary }, svg, tip);
    let spots = [], active = -1, width = 0;
    const y = value => pad.top + (max - value) / (max - min) * (HEIGHT - pad.top - pad.bottom);
    function draw() {
      width = box.clientWidth; if (!width) return;
      svg.setAttribute("viewBox", "0 0 " + width + " " + HEIGHT); svg.replaceChildren();
      const step = (width - pad.left - pad.right) / (points.length - 1);
      spots = points.map((p, i) => ({ ...p, x: pad.left + step * i, y: y(p.value) }));
      for (const value of [min, (min + max) / 2, max]) svg.append(s("line", { class: "grid", x1: pad.left, x2: width - pad.right, y1: y(value), y2: y(value) }), s("text", { x: pad.left - 8, y: y(value) + 4, "text-anchor": "end" }, fmt(value, Number.isInteger(value) ? 0 : 1)));
      svg.append(s("line", { class: "goal", x1: pad.left, x2: width - pad.right, y1: y(target), y2: y(target) }), s("text", { x: pad.left + 4, y: y(target) - 7 }, targetLabel + " " + fmt(target, places)));
      if (active >= 0) svg.append(s("line", { class: "cross", x1: spots[active].x, x2: spots[active].x, y1: pad.top, y2: HEIGHT - pad.bottom }));
      svg.append(s("polyline", { class: "line", points: spots.map(p => p.x + "," + p.y).join(" ") }));
      const wide = width / points.length > 140;
      spots.forEach((p, i) => { svg.append(s("circle", { class: "dot", cx: p.x, cy: p.y, r: i === active ? 6 : 4.5 })); svg.append(s("text", { x: p.x, y: HEIGHT - 6, "text-anchor": i === 0 ? "start" : i === spots.length - 1 ? "end" : "middle" }, wide ? p.label : p.short || p.label)); });
      const last = spots.at(-1); svg.append(s("text", { class: "dm-end", x: last.x + 10, y: last.y + 5 }, fmt(last.value, places)));
    }
    function show(i) {
      active = i; draw(); tip.hidden = i < 0; if (i < 0) return;
      tip.textContent = spots[i].label + ": " + fmt(spots[i].value, places);
      tip.style.left = Math.min(width - 70, Math.max(70, spots[i].x)) + "px";
    }
    box.addEventListener("pointermove", event => { const x = event.clientX - box.getBoundingClientRect().left; show(spots.reduce((best, p, i) => Math.abs(p.x - x) < Math.abs(spots[best].x - x) ? i : best, 0)); });
    box.addEventListener("pointerleave", () => show(-1));
    box.addEventListener("blur", () => show(-1));
    box.addEventListener("keydown", event => { const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key]; if (!by) return; event.preventDefault(); show(active < 0 ? points.length - 1 : Math.min(points.length - 1, Math.max(0, active + by))); });
    new ResizeObserver(draw).observe(box);
    return h("div", {}, box, h("details", {}, h("summary", {}, "Show as a table"), K.table([["When", p => p.label], [label, p => fmt(p.value, places), { num: true }]], points, { caption: label })));
  }
  const mockTrend = (mocks, target) => trend({ label: "JAMB mock score", points: mocks.map((m, i) => ({ label: "Mock " + (i + 1) + ", " + shortDate(m.date), short: "Mock " + (i + 1), value: m.total })), target, targetLabel: "Target", min: 180, max: 300 });

  const agenda = list => h("ol", { className: "dm-list" }, list.map(item => h("li", {}, h("div", { className: "dm-date" }, h("b", {}, String(Number(item.date.slice(8)))), h("span", {}, new Date(item.date + "T12:00:00").toLocaleDateString("en-NG", { month: "short" }))), h("div", { className: "dm-main" }, h("strong", {}, item.title), h("small", {}, daysAway(item.date) + " · " + item.detail)), tag(item.kind, item.kind === "Exam" ? "accent" : undefined))));

  function reportTable(report, { parts = true } = {}) {
    const extra = parts ? "dm-part" : "dm-part sr-only";
    const head = (text, className) => h("th", { scope: "col", className: className || "" }, text);
    return h("table", { className: "dm-report num" }, h("caption", { className: "sr-only" }, report.term + " results"),
      h("thead", {}, h("tr", {}, head("Subject"), parts ? [head("CA /40", extra), head("Exam /60", extra)] : null, head("Total"), head("Class average"), head("Grade"))),
      h("tbody", {}, report.subjects.map(s => h("tr", { className: s.total < 55 ? "is-low" : "" }, h("th", { scope: "row" }, s.name), parts ? [h("td", { className: extra }, String(s.ca)), h("td", { className: extra }, String(s.exam))] : null, h("td", { className: "dm-total" }, String(s.total)), h("td", {}, String(s.classAverage)), h("td", {}, s.grade + " ", h("small", { className: "dm-help dm-part" }, s.remark))))));
  }

  /* ---------- parent ---------- */
  let child = data.parent.children[0], reportIndex = 0;
  const unread = new Set(data.parent.notices.filter(n => n.unread));

  function parentReport() {
    const report = child.reports[reportIndex];
    const pick = h("select", { "aria-label": "Term", onchange: event => { reportIndex = Number(event.target.value); section.replaceWith(parentReport()); document.querySelector(".dm-print select").focus(); } }, child.reports.map((r, i) => h("option", { value: i, selected: i === reportIndex }, r.term)));
    const section = withTools(card("Report card", h("p", { className: "dm-help" }, child.name + ", " + child.school + ". Average " + fmt(report.average) + "%, position " + ordinal(report.position) + " of " + report.classSize + ". Attended " + report.attended[0] + " of " + report.attended[1] + " days. Published by the school on " + K.date(report.publishedOn) + "."),
      reportTable(report),
      h("dl", { className: "dm-comments" }, h("div", {}, h("dt", {}, "Class teacher"), h("dd", {}, report.teacher)), h("div", {}, h("dt", {}, "Principal"), h("dd", {}, report.principal)))), pick, K.button("Print", () => window.print()));
    section.classList.add("dm-print");
    return section;
  }
  const ordinal = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");

  function attendanceCard() {
    const a = child.attendance, days = a.present + a.absent + a.late, word = { present: "Present", late: "Late", absent: "Absent" };
    const notes = a.recent.filter(d => d.note);
    return card("Attendance this term", h("p", {}, "In school on " + (a.present + a.late) + " of " + days + " days" + (a.late ? ", late " + (a.late === 1 ? "once" : a.late + " times") : "") + "."),
      h("ul", { className: "dm-days", "aria-label": "Last ten school days" }, a.recent.map(d => h("li", { "data-status": d.status }, h("span", {}, shortDate(d.date)), h("b", { "aria-hidden": "true" }, { present: "✓", late: "L", absent: "A" }[d.status]), h("span", {}, word[d.status])))),
      notes.length ? h("ul", { className: "dm-list" }, notes.map(d => h("li", {}, h("small", {}, shortDate(d.date) + ", " + word[d.status].toLowerCase() + ": " + d.note)))) : null);
  }

  function noticesCard() {
    const mine = data.parent.notices.filter(n => !n.child || n.child === child.id);
    const fresh = mine.filter(n => unread.has(n));
    const section = card("Notices from the school", h("ul", { className: "dm-list" }, mine.map(n => h("li", {}, h("div", { className: "dm-main" }, h("strong", {}, n.title), h("p", {}, n.body), h("small", {}, n.from + " · " + shortDate(n.date))), unread.has(n) ? tag(n.important ? "Important" : "New", "accent") : null))));
    if (fresh.length) withTools(section, K.button("Mark all as read", () => { fresh.forEach(n => unread.delete(n)); section.replaceWith(noticesCard()); }, "quiet"));
    return section;
  }

  function targetsCard() {
    const now = child.reports[0].average, latest = child.mocks?.at(-1);
    const section = card(child.mocks ? "Progress towards targets" : "Progress towards the target",
      goal("Term average", now, child.averageTarget, 100, fmt(child.averageTarget - now) + " points to go. " + change(now, child.reports[1].average) + " since last term.", "%"),
      latest ? goal("JAMB mock, out of 400", latest.total, child.mockTarget, 400, child.mockTarget - latest.total + " marks to go. " + change(latest.total, child.mocks.at(-2).total, 0) + " since the last mock.") : null);
    section.append(child.mocks ? mockTrend(child.mocks, child.mockTarget)
      : trend({ label: "Term average (%)", points: child.history.map(p => ({ ...p, short: p.label.replace(/^.*, /, "") })), target: child.averageTarget, targetLabel: "Target", min: 50, max: 80, places: 1 }));
    return section;
  }

  function privacyCard() {
    const list = (title, items) => h("div", {}, h("h3", {}, title), h("ul", {}, items.map(text => h("li", {}, text))));
    const section = card("What is shared, and with whom", h("div", { className: "dm-privacy" },
      list("You can see", ["Results the school has published", "Attendance and notes from the register", "School CBT mock scores", "Progress towards targets", "Notices for " + child.first + "'s class and the whole school"]),
      list("You won't see", ["Marks the school is still checking", child.first + "'s private notes, tasks and quiz answers", "Other students' names or results"]),
      list("Who can see " + child.first + "'s record", ["Staff at the school who need it", "Parents and guardians the school has linked", "Nobody else, unless the school links them"])));
    section.append(h("div", { className: "dm-privacy-foot" }, h("p", {}, "You agreed to receive " + child.first + "'s record on " + K.date(child.linkedOn) + ", using a one-time code from the school. You can stop at any time. The school keeps its own record."), h("a", { className: "button", href: "/parents" }, "How to link your child")));
    return section;
  }

  function renderParent() {
    root.dataset.mode = "secondary";
    const report = child.reports[0], a = child.attendance, days = a.present + a.absent + a.late, latest = child.mocks?.at(-1), next = child.upcoming[0];
    const tabs = h("div", { className: "dm-tabs", role: "group", "aria-label": "Choose a child" }, data.parent.children.map(c => h("button", { type: "button", "aria-pressed": String(c === child), onclick: () => { child = c; reportIndex = 0; renderParent(); main.querySelector(".dm-tabs [aria-pressed='true']").focus(); } }, c.first, h("small", {}, c.className))));
    main.replaceChildren(
      h("header", { className: "dm-head" }, h("div", {}, h("h1", {}, child.first + "'s progress"), h("p", {}, child.className + " · " + child.school)), tabs),
      figures([
        ["Term average", fmt(report.average) + "%", "", change(report.average, child.reports[1].average) + " points since last term"],
        latest ? ["Latest JAMB mock", String(latest.total), "/ 400", change(latest.total, child.mocks.at(-2).total, 0) + ". Target " + child.mockTarget] : ["Class position", ordinal(report.position), "of " + report.classSize, "Was " + ordinal(child.reports[1].position) + " last term"],
        ["Attendance", Math.round((a.present + a.late) / days * 100) + "%", "", a.absent === 1 ? "1 day absent this term" : a.absent + " days absent this term"],
        ["Next assessment", shortDate(next.date), "", next.title]]),
      h("section", { className: "dm-note", "aria-labelledby": "dm-attention" }, h("h2", { id: "dm-attention", className: "dm-label" }, "Needs attention"), h("p", {}, child.focus)),
      h("div", { className: "dm-cols" }, h("div", { className: "dm-stack" }, parentReport(), targetsCard()), h("div", { className: "dm-stack" }, noticesCard(), card("Coming up", agenda(child.upcoming)), attendanceCard())),
      privacyCard());
  }

  /* ---------- student ---------- */
  let student = new URLSearchParams(location.search).get("path") === "secondary" ? data.secondary : data.university;
  const done = new Set();

  function tasksCard(s) {
    const total = s.tasks.length, line = h("p", { className: "dm-help", role: "status" });
    const say = () => { const count = s.tasks.filter(t => done.has(t)).length, minutes = s.minutes[0] + s.tasks.filter(t => done.has(t)).reduce((sum, t) => sum + t.minutes, 0); line.textContent = count + " of " + total + " done. " + minutes + " of " + s.minutes[1] + " minutes studied this week."; };
    const list = h("ul", { className: "dm-list dm-tasks" }, s.tasks.map(t => h("li", {}, h("label", {}, h("input", { type: "checkbox", checked: done.has(t), onchange: event => { if (event.target.checked) done.add(t); else done.delete(t); say(); } }), h("span", {}, h("strong", {}, t.title), h("small", {}, daysAway(t.date) + " · " + t.minutes + " min · " + t.why))))));
    say();
    return withTools(card("Revision tasks", line, list), h("a", { className: "button", href: "/study-calendar" }, "Study calendar"));
  }
  const practiceCard = s => card("Recent practice", h("ul", { className: "dm-list" }, s.practice.map(p => h("li", {}, h("div", { className: "dm-main" }, h("strong", {}, p.topic), h("small", {}, p.subject + " · " + daysAway(p.date))), h("span", { className: "dm-score num" }, p.correct + "/" + p.total)))));
  const actionsCard = s => card("After that", h("ul", { className: "dm-list dm-links" }, s.actions.map(([title, why, href]) => h("li", {}, h("a", { href }, h("span", {}, h("strong", {}, title), h("small", {}, why)), h("span", { "aria-hidden": "true" }, "→"))))));

  function cgpaCard(s, points, overall) {
    let running = [];
    const line = s.semesters.map(term => { running = running.concat(term.courses); return { label: term.name, short: term.name.replace(" semester", ""), value: C.summarize(running, points).gpa }; });
    const need = C.forecast(overall, s.remaining, s.target, s.target, s.scale).required;
    const out = h("output", { htmlFor: "dm-what-if" }), slider = h("input", { id: "dm-what-if", type: "range", min: 2, max: 5, step: .05, value: 4.6, oninput: () => say() });
    const say = () => { const gpa = Number(slider.value), result = C.forecast(overall, s.thisSemester, s.target, gpa, s.scale).projected; out.textContent = "A " + fmt(gpa, 2) + " GPA this semester (" + s.thisSemester + " units) makes your CGPA " + fmt(result, 2) + "."; slider.setAttribute("aria-valuetext", out.textContent); };
    say();
    const section = card("CGPA and target", goal("CGPA", overall.gpa, s.target, s.scale, "Average " + fmt(need, 2) + " over your remaining " + s.remaining + " units to finish with " + s.targetName + "."),
      trend({ label: "CGPA", points: line, target: s.target, targetLabel: s.targetName, min: 3, max: 5, places: 2 }),
      h("div", { className: "dm-plan" }, h("label", { htmlFor: "dm-what-if" }, h("strong", {}, "What if this semester goes well?")), slider, out));
    return withTools(section, h("a", { className: "button", href: "/cgpa-calculator" }, "Try your own grades"));
  }
  function semesterCard(s, points) {
    const term = s.semesters.at(-1), sum = C.summarize(term.courses, points);
    return card("Last semester's courses", h("p", { className: "dm-help" }, term.name + " · " + sum.units + " units · GPA " + fmt(sum.gpa, 2)), h("table", { className: "dm-report num" }, h("caption", { className: "sr-only" }, "Courses and grades"), h("thead", {}, h("tr", {}, ["Course", "Units", "Points", "Grade"].map(text => h("th", { scope: "col" }, text)))), h("tbody", {}, term.courses.map(c => h("tr", {}, h("th", { scope: "row" }, c.code, h("small", { className: "dm-help" }, " " + c.title)), h("td", {}, String(c.units)), h("td", {}, String(c.units * points[c.grade])), h("td", {}, c.grade))))));
  }

  function renderStudent() {
    const s = student, uni = s.id === "university", points = C.gradeDefaults[s.scale], next = s.upcoming[0];
    root.dataset.mode = s.id;
    const tabs = h("div", { className: "dm-tabs", role: "group", "aria-label": "Choose a study path" }, [data.university, data.secondary].map(p => h("button", { type: "button", "aria-pressed": String(p === s), onclick: () => { student = p; history.replaceState(null, "", location.pathname + (p.id === "secondary" ? "?path=secondary" : "")); renderStudent(); main.querySelector(".dm-tabs [aria-pressed='true']").focus(); } }, p.id === "university" ? "University" : "Secondary", h("small", {}, p.id === "university" ? "CGPA and courses" : "Term results and JAMB"))));
    let strip, left;
    if (uni) {
      const overall = C.summarize(s.semesters.flatMap(t => t.courses), points), last = C.summarize(s.semesters.at(-1).courses, points), before = C.summarize(s.semesters.slice(0, -1).flatMap(t => t.courses), points), p = s.practice[0];
      strip = [["CGPA", fmt(overall.gpa, 2), "/ 5.0", change(overall.gpa, before.gpa, 2) + " last semester"], ["Last semester GPA", fmt(last.gpa, 2), "/ 5.0", last.units + " units"], ["Latest quiz", p.correct + "/" + p.total, "", p.subject + ", " + p.topic.toLowerCase()], ["Next assessment", shortDate(next.date), "", next.title]];
      left = [cgpaCard(s, points, overall), tasksCard(s), semesterCard(s, points)];
    } else {
      const latest = s.mocks.at(-1), before = s.mocks.at(-2);
      strip = [["Latest JAMB mock", String(latest.total), "/ 400", change(latest.total, before.total, 0) + " since the last mock"], ["Term average", fmt(s.report.average) + "%", "", change(s.report.average, s.previousReport.average) + " points since last term"], ["Marks to JAMB target", String(s.mockTarget - latest.total), "", "Target " + s.mockTarget + " / 400"], ["Next assessment", shortDate(next.date), "", next.title]];
      left = [card("JAMB mock and target", goal("Latest mock, out of 400", latest.total, s.mockTarget, 400, latest.subjects.map(([name, mark]) => name + " " + mark).join(" · ")), mockTrend(s.mocks, s.mockTarget)), tasksCard(s), withTools(card("Last term's results", h("p", { className: "dm-help" }, s.report.term + " · average " + fmt(s.report.average) + "% · target " + s.averageTarget + "%"), reportTable(s.report, { parts: false })), h("a", { className: "button", href: "/demo/parent" }, "See what parents see"))];
    }
    main.replaceChildren(
      h("header", { className: "dm-head" }, h("div", {}, h("h1", {}, "Welcome back, " + s.first), h("p", {}, s.place)), tabs),
      h("section", { className: "dm-next", "aria-labelledby": "dm-next" }, h("div", {}, h("p", { className: "dm-label" }, "Do this next"), h("h2", { id: "dm-next" }, s.next.title), h("p", {}, s.next.why)), h("a", { className: "button primary", href: s.next.href }, s.next.action, h("span", { "aria-hidden": "true" }, "→"))),
      figures(strip),
      h("div", { className: "dm-cols" }, h("div", { className: "dm-stack" }, left), h("div", { className: "dm-stack" }, card("Coming up", agenda(s.upcoming)), practiceCard(s), actionsCard(s))));
  }

  /* ---------- page ---------- */
  const theme = document.getElementById("dm-theme");
  const nameTheme = () => theme.setAttribute("aria-label", "Switch to " + (root.dataset.theme === "dark" ? "light" : "dark") + " theme");
  theme.addEventListener("click", () => { root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark"; try { localStorage.setItem("gradepath-theme", root.dataset.theme); } catch { /* the theme still changes for this visit */ } nameTheme(); });
  nameTheme();
  document.querySelector('.dm-switch a[href="/demo/' + view + '"]').setAttribute("aria-current", "page");
  if (view === "parent") renderParent(); else renderStudent();
  window.GradePathMotion?.group(main.querySelectorAll(".card"));
})();
