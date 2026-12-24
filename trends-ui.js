/* The Trends page in School Box online: students, attendance, published results and fees from term to term, and fees by
   programme. Read only; the server leaves out whatever this person's roles don't include. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, money, percent, table, stats, heading, button, bars } = K;
  const count = n => n.toLocaleString("en-NG"), blank = (v, show) => v === null || v === undefined ? "–" : show(v);
  let campus = "", from = "";

  function tabs({ school, info }) {
    campus = ""; from = "";
    if (!info.permissions.some(p => ["students.view", "results.view", "finance.report"].includes(p))) return [];
    return [{ id: "trends", label: "Trends", render: (panel, reload) => render(panel, reload, school, info) }];
  }

  const label = t => t.name + ", " + t.session;
  /* The same term a year earlier is the fair comparison: a third term isn't like a first. */
  const yearBefore = (terms, t, has) => terms.filter(x => x.number === t.number && x.session < t.session && has(x)).at(-1);
  function headline(terms, name, value, show, unit) {
    const t = terms.filter(x => value(x) !== null && value(x) !== undefined).at(-1); if (!t) return null;
    const old = yearBefore(terms, t, x => value(x) !== null && value(x) !== undefined), by = old && Math.round((value(t) - value(old)) * 10) / 10;
    return [name, show(value(t)), label(t) + (old ? ". " + (by === 0 ? "Same as" : Math.abs(by) + unit + (by > 0 ? " higher than" : " lower than")) + " in " + old.session : "")];
  }

  async function render(panel, reload, school, info) {
    const d = await K.api("/schools/" + school.id + "/trends" + (campus ? "?campusId=" + encodeURIComponent(campus) : "")), terms = d.terms, now = terms.at(-1);
    const pick = (text, value, options, change) => { const el = h("select", { onchange: () => change(el.value) }, options.map(([v, t]) => h("option", { value: v, selected: v === value }, t))); return h("label", { className: "field ws-narrow" }, text, el); };
    const word = info.programmes?.length || ["university", "polytechnic", "college_of_education"].includes(info.kind) ? "semester" : "term";
    panel.append(h("p", { className: "help" }, "How the school is doing from " + word + " to " + word + ", for up to 12 of them. Results count once they are published." + (d.campuses.length || info.campuses.length < 2 ? "" : " Only the campus you work in is counted.")));
    if (d.campuses.length) panel.append(pick("Campus", campus, [["", "Every campus you can see"], ...d.campuses.map(c => [c.id, c.name])], v => { campus = v; reload(); }));
    if (!terms.length) { panel.append(h("p", { className: "empty" }, "Add the school year and its terms first. Figures appear here as the school uses GradePath.")); return; }

    const collected = t => t.fees?.collected, year = d.years.at(-1), last = d.years.at(-2), more = year && last ? year.students - last.students : 0;
    const top = [year && ["Students this year", count(year.students), last ? (more === 0 ? "Same as " : count(Math.abs(more)) + (more > 0 ? " more than " : " fewer than ")) + last.name : year.name],
      d.sees.attendance && headline(terms, "Attendance", t => t.attendance, percent, " points"), d.sees.results && headline(terms, "Average mark", t => t.average, String, " points"), d.sees.fees && headline(terms, "Fees collected", collected, percent, " points")].filter(Boolean);
    if (top.length) panel.append(stats(top));

    const points = (value, show, none) => terms.map(t => { const v = value(t) ?? null; return { label: label(t), short: t.session + " " + word + " " + t.number, value: v, text: v === null ? none : show(v), now: t.current }; });
    const charts = [[d.sees.attendance, "Attendance", t => t.attendance, percent, "nothing recorded"], [d.sees.results, "Average mark", t => t.average, v => v + " out of 100", "nothing published"], [d.sees.fees, "Fees collected", collected, v => percent(v) + " of what was billed", "nothing billed"]]
      .filter(([see, , value]) => see && terms.filter(t => (value(t) ?? null) !== null).length > 1);
    if (charts.length) panel.append(h("div", { className: "charts" }, charts.map(([, name, value, show, none]) => bars(name, points(value, show, none), { max: 100, ends: "0 to 100" }))));
    else panel.append(h("p", { className: "help" }, "Charts appear once two " + word + "s have figures."));

    const columns = [[word === "term" ? "Term" : "Semester", t => label(t) + (t.current ? ", so far" : "")],
      ...(d.sees.attendance ? [["Attendance", t => blank(t.attendance, percent), { num: 1 }]] : []),
      ...(d.sees.results ? [["Average mark", t => [blank(t.average, String), t.leftOut ? h("span", { className: "help ws-block" }, t.leftOut + (t.leftOut === 1 ? " class" : " classes") + " left out") : null], { num: 1 }], ["Students with results", t => count(t.assessed || 0), { num: 1 }]] : []),
      ...(d.sees.fees ? [["Billed", t => blank(t.fees, f => money(f.billed)), { num: 1 }], ["Paid", t => blank(t.fees, f => money(f.paid)), { num: 1 }], ["Outstanding", t => blank(t.fees, f => money(f.outstanding)), { num: 1 }], ["Collected", t => blank(collected(t), percent), { num: 1 }]] : [])];
    const newest = [...terms].reverse();
    if (columns.length > 1) panel.append(...heading("Every number"), table(columns, newest, { caption: "Every number" }),
      terms.some(t => t.leftOut) ? h("p", { className: "help" }, "A class is left out when its marks no longer add up to 100, for example after the assessments were changed.") : null,
      h("div", { className: "actions" }, button("Download", () => K.saveCsv("trends", [[columns[0][0], "Attendance %", "Average mark", "Students with results", "Billed", "Paid", "Outstanding", "Collected %"], ...newest.map(t => [label(t), t.attendance ?? "", t.average ?? "", d.sees.results ? t.assessed || 0 : "", t.fees ? t.fees.billed / 100 : "", t.fees ? t.fees.paid / 100 : "", t.fees ? t.fees.outstanding / 100 : "", collected(t) ?? ""])]))));
    if (d.years.length > 1) panel.append(...heading("Students by year"), table([["School year", y => y.name], ["Students", y => count(y.students), { num: 1 }]], [...d.years].reverse(), { caption: "Students by year" }));

    if (d.programmes.length) {
      const billed = newest.filter(t => d.programmes.some(p => p.termId === t.id)); if (!billed.some(t => t.id === from)) from = billed[0].id;
      const box = h("div", {}), draw = () => box.replaceChildren(table([["Programme", p => p.name], ["Invoices", p => count(p.invoices), { num: 1 }], ["Billed", p => money(p.billed), { num: 1 }], ["Paid", p => money(p.paid), { num: 1 }], ["Outstanding", p => money(p.outstanding), { num: 1 }], ["Collected", p => blank(p.collected, percent), { num: 1 }]], d.programmes.filter(p => p.termId === from), { sort: true, caption: "Fees by programme" }));
      draw(); panel.append(...heading("Fees by programme", "Counted under the programme each student was on when the invoice was sent."), pick(word === "term" ? "Term" : "Semester", from, billed.map(t => [t.id, label(t)]), v => { from = v; draw(); }), box);
    }
  }
  window.GradePathTrends = { tabs };
})();
