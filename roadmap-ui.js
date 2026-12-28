/* Course roadmap (/course-roadmap): a programme's published structure beside the student's own results. Data and sums: course-catalogue.js. */
(function () {
  "use strict";
  const host = document.getElementById("roadmap-host"), S = window.GradePathStudy, R = window.GradePathCourses, GP = window.GP, Kit = window.GradePathKit;
  if (!host || !S || !R) return;
  const { h, button, table, stats, heading, more, tag, status } = Kit, { state, C } = GP;
  const KEY = "gradepath-roadmap", KINDS = { C: "Core", R: "Required", E: "Elective" }, KIND = { C: "core", R: "required", E: "elective" }, STATUS = { passed: ["Passed", "good"], now: ["This semester", "info"], failed: ["To repeat", "bad"], open: ["Can take", "accent"], later: ["Later", ""] };
  let slug = "", level = "", semester = "", notes = null, part = "";
  try { slug = JSON.parse(localStorage.getItem(KEY) || "{}").slug || ""; } catch { /* choose again */ }
  const every = R.list(), same = (a, b) => a.toLowerCase().replace(/[^a-z]/g, "") === b.toLowerCase().replace(/[^a-z]/g, "");

  /* The student's own programme if it is held, or the NUC's version of it. */
  function guess() {
    const p = state.university?.profile || {}, fits = x => p.programme && x.name.toLowerCase().split("(")[0].trim() && p.programme.toLowerCase().includes(x.name.toLowerCase().split("(")[0].trim());
    const mine = R.universities.find(u => p.institution && same(u.name, p.institution));
    return (every.find(x => mine && x.university === mine.id && fits(x)) || every.find(x => x.university === "nuc" && fits(x)) || every[0]).slug;
  }
  const noteFor = code => notes?.find(n => R.compact(n.code) === R.compact(code));

  function courseCell(c, map) {
    const n = noteFor(c.code), hours = c.lecture === null ? "" : [c.lecture ? c.lecture + " lecture hours" : "", c.practical ? c.practical + " practical hours" : ""].filter(Boolean).join(", ");
    return [h("strong", {}, c.code), h("span", {}, " " + c.title), c.about ? h("span", { className: "rm-about" }, c.about) : null, h("span", { className: "rm-about" }, [hours, c.after.length ? "Suggested after: " + c.after.map(x => x + (map.get(x) === "passed" ? " ✓" : "")).join(", ") : ""].filter(Boolean).join(". ")), n ? button("Study notes", () => window.GradePathNotes.open(n.slug), "quiet") : null].filter(Boolean);
  }
  function addable() { const u = state.university, t = u?.terms.find(x => x.id === u.current); return t && !t.semester ? t : null; }

  function draw() {
    const p = R.programme(slug) || R.programme(slug = guess()), sums = R.progress(p, { terms: state.university?.terms || [], semesters: state.semesters, points: state.points }), line = status(), national = p.university === "nuc", profile = state.university?.profile || {};
    const choose = (label, options, value, onchange) => h("label", { className: "field" }, label, h("select", { onchange: event => onchange(event.target.value) }, options.map(([v, t]) => h("option", { value: v, selected: v === value }, t))));
    const inUni = every.filter(x => x.university === p.university), faculties = [...new Set(inUni.map(x => x.faculty))], departments = [...new Set(inUni.filter(x => x.faculty === p.faculty).map(x => x.department))], take = list => { slug = list[0].slug; level = semester = part = ""; keep(); draw(); };
    const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ slug })); } catch { /* chosen for this visit */ } };
    const semesters = [...new Set(R.allCourses(p).map(c => c.semester).filter(Boolean))], held = profile.institution && R.universities.some(u => same(u.name, profile.institution));
    const levels = p.levels.filter(l => !level || String(l.level) === level), started = sums.passed || state.semesters.length || (state.university?.terms || []).length;
    const next = R.nextCourses(p, sums, { limit: addable()?.limit || 24, part: part || null }), term = addable();
    const linked = levels.flatMap(l => l.courses).filter(c => c.after.length), text = linked.flatMap(c => c.after.map(b => b + " -> " + c.code)).concat([...new Set(linked.flatMap(c => [c.code, ...c.after]))].map(code => { const c = R.allCourses(p).find(x => x.code === code); return code + ": " + c.title + ". " + c.about; })).join("\n");

    host.replaceChildren(
      h("div", { className: "fields" }, choose("University", R.universities.map(u => [u.id, u.name]), p.university, v => take(every.filter(x => x.university === v))), choose("Faculty", faculties.map(f => [f, f]), p.faculty, v => take(inUni.filter(x => x.faculty === v))), choose("Department", departments.map(d => [d, d]), p.department, v => take(inUni.filter(x => x.department === v))),
        choose("Programme", inUni.filter(x => x.department === p.department).map(x => [x.slug, x.name]), p.slug, v => take([{ slug: v }])), choose("Level", [["", "All levels"], ...p.levels.map(l => [String(l.level), l.level + " level"])], level, v => { level = v; draw(); }), semesters.length ? choose("Semester", [["", "All semesters"], ...Object.entries(R.SEMESTERS).filter(([id]) => semesters.includes(id))], semester, v => { semester = v; draw(); }) : null),
      profile.institution && !held ? h("p", { className: "notice" }, "GradePath doesn't hold a verified course list for " + profile.institution + ". This is " + (national ? "the national minimum your university builds on" : "another university's list") + ". Use your own department's handbook to register.") : null,
      h("div", { className: "notice" }, h("p", {}, h("strong", {}, "Source: "), h("a", { href: p.source.url, target: "_blank", rel: "noopener" }, p.source.name), (p.source.page ? ", page " + p.source.page : "") + ". Read " + Kit.date(p.source.checked) + "."), h("ul", {}, p.notes.map(n => h("li", {}, n))), h("p", {}, "“Suggested after” is GradePath's advice from what the courses cover. It isn't an official prerequisite.")),
      ...heading("Your progress", started ? "From the results in Grades and targets, and the courses you registered in My courses." : "Add your results in Grades and targets, and this fills in."),
      stats([["Courses passed", sums.passed + " of " + R.allCourses(p).length], ["Units passed", sums.passedUnits + (sums.otherUnits ? " + " + sums.otherUnits + " other" : "")], ["Still to pass", sums.outstanding.length + " courses, " + sums.outstandingUnits + " units"]]),
      h("p", { className: "notes-progress" }, h("progress", { max: 100, value: sums.percent, "aria-label": "Core and required courses passed" }), h("span", {}, sums.percent + "% of core and required courses passed")),
      h("div", { className: "actions" }, button("Add results", () => GP.go("grades")), button("My courses", () => GP.go("courses"))),
      ...heading("What to take next", "Courses to repeat come first, then the earliest ones you are ready for, up to " + (term?.limit || 24) + " units. Check what your department offers before you register."),
      semesters.length ? choose("For", [["", "Any semester"], ["1", "First semester"], ["2", "Second semester"]], part, v => { part = v; draw(); }) : null,
      table([["Course", c => courseCell(c, sums.status)], ["Units", c => c.units, { num: true }], ["Level", c => c.level], ["", c => term ? button("Add to " + C.termName(term), event => Kit.act(line, async () => {
        const course = C.universityCourse({ code: c.code, title: c.title, units: c.units, kind: KIND[c.status], carryover: sums.status.get(c.code) === "failed" }); if (!course) throw new Error("This course couldn't be added.");
        if (term.courses.some(x => R.compact(x.code) === R.compact(c.code))) throw new Error(c.code + " is already in this semester.");
        term.courses.push(course); if (!GP.commit()) { term.courses.pop(); throw new Error("This browser couldn't save the change."); } setTimeout(draw, 600);
      }, c.code + " added.", event.currentTarget)) : ""]].slice(0, term ? 4 : 3), next.courses, { empty: "Nothing is left to suggest here.", caption: "Suggested next courses" }), next.courses.length ? h("p", { className: "help" }, next.units + " units in all." + (term ? "" : " Start a semester in My courses to add these with one press.")) : null, line.el,
      ...heading("Courses by level"),
      h("div", { className: "rm-levels" }, levels.map(l => { const by = sums.byLevel.find(x => x.level === l.level), rows = l.courses.filter(c => !semester || c.semester === semester || (semester !== "L" && c.semester === "B")); return h("details", { className: "rm-level", open: Boolean(level) || String(profile.level) === String(l.level) || (!profile.level && l === levels[0]) }, h("summary", {}, l.level + " level", h("span", { className: "help" }, l.courses.reduce((n, c) => n + c.units, 0) + " units, " + by.passed + " of " + by.total + " courses passed")),
        table([["Course", c => courseCell(c, sums.status)], ["Units", c => c.units, { num: true }], ["Kind", c => KINDS[c.status]], ["Semester", c => c.semester ? R.SEMESTERS[c.semester] : "Not stated"], ["You", c => tag(...STATUS[sums.status.get(c.code)])]], rows, { caption: l.level + " level courses", empty: "No course at this level in that semester." })); })),
      ...(linked.length ? [...heading("How the courses build on each other", "GradePath's suggested order, as a diagram you can explore."), h("div", { className: "actions" }, button("See " + (level ? level + " level" : "the whole programme") + " as a map", () => GP.open("diagrams", { outline: "# " + p.name.split(" (")[0] + (level ? ", " + level + " level" : "") + "\n" + text, type: "layers", source: "roadmap", course: p.name.split(" (")[0] })))] : []),
      ...heading("To graduate"), p.rules ? h("ul", {}, p.rules.map(r => h("li", {}, r))) : h("p", {}, "This university's graduation rules aren't on the page GradePath read. Ask your department. The national minimum is on the NUC programme."), h("p", {}, h("strong", {}, "Practical training: "), p.practicalRule),
      more("My university isn't here", h("p", {}, "GradePath adds a university only from its own published course list, so nothing here is guessed. If your department has one online, send the link through Help in Account.")));
  }
  S.page("roadmap", asked => {
    if (asked?.slug) { slug = asked.slug; level = asked.level || ""; semester = part = ""; }
    if (!slug || !R.programme(slug)) slug = guess(); draw();
    if (!notes) fetch("/notes/index.json").then(r => r.ok ? r.json() : null).then(data => { if (data?.courses?.length) { notes = data.courses; draw(); } }).catch(() => { /* the page works without the links */ });
  });
})();
