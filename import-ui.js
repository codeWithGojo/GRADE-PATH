/* "Import and export" in School Box online: bring in students and staff from Excel or CSV, and download the school's records.
   The file is opened here (sheets.js). The server checks every row, says what would happen, and saves only what was shown. */
(function () {
  "use strict";
  const K = window.GradePathKit, Sheets = window.GradePathSheets;
  if (!K || !Sheets) return;
  const { h, date, button, status, act, form, table, stats, more, heading } = K;
  const many = (n, one, all = one + "s") => n.toLocaleString("en-NG") + " " + (n === 1 ? one : all);
  const field = (key, name, ...others) => ({ key, names: [name, ...others] });
  const KINDS = {
    students: { name: "Students", one: "student", all: "students", key: "Admission no", required: ["admissionNo"], start: ["admissionNo", "fullName", "className", "gender", "dateOfBirth"], example: ["GSS/2026/014", "Ada Obi", "SS1 Gold", "F", "25/03/2011", ""],
      fields: [field("admissionNo", "Admission no", "Admission number", "Adm no", "Reg no", "Registration number", "Matric no", "Matriculation number", "Student ID"), field("fullName", "Full name", "Name", "Student name", "Student"), field("className", "Class", "Class name"), field("gender", "Gender", "Sex"), field("dateOfBirth", "Date of birth", "DOB", "Birth date", "Birthday"), field("campus", "Campus", "Branch")] },
    staff: { name: "Staff", one: "member of staff", all: "members of staff", key: "Email", required: ["email"], start: ["email", "fullName", "staffNo", "jobTitle", "phone"], example: ["teacher@example.com", "Tolu Ade", "ST/014", "Biology teacher", "0801 234 5678", "B.Sc. Biology", "02/09/2024", "", "", ""],
      fields: [field("email", "Email", "Email address", "E-mail"), field("fullName", "Full name", "Name", "Staff name"), field("staffNo", "Staff no", "Staff number", "Staff ID"), field("jobTitle", "Job title", "Position", "Title"), field("phone", "Phone", "Phone number", "Telephone", "Mobile"), field("qualification", "Qualification", "Qualifications"), field("startedOn", "Start date", "Started on", "Date employed", "Employment date"), field("role", "Role"), field("campus", "Campus", "Branch"), field("department", "Department")] }
  };
  const DOES = { add: "New", change: "Changes", same: "No change", skip: "Left alone", problem: "Problem" };

  function save(name, sheets, kind) {
    const file = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (kind === "csv") { K.saveCsv(file, [sheets[0].columns, ...sheets[0].rows]); return Promise.resolve(); }
    return Sheets.writeXlsx(sheets).then(bytes => { const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })); h("a", { href: url, download: file + ".xlsx" }).click(); setTimeout(() => URL.revokeObjectURL(url), 60_000); });
  }

  function tabs({ school, info }) {
    const can = (...keys) => keys.some(k => info.permissions.includes(k));
    if (!can("students.create", "students.edit", "staff.manage", "students.view", "staff.view", "academics.manage", "results.view", "attendance.manage", "finance.view", "guardians.manage", "admissions.manage")) return [];
    const api = (path, method, data) => K.api("/schools/" + school.id + "/" + path, method, data);
    return [{ id: "import-export", label: "Import and export", render: panel => page(panel, api, info, school) }];
  }

  async function page(panel, api, info, school) {
    const may = await api("import-export"), into = Object.keys(KINDS).filter(k => may[k].add || may[k].change);
    if (into.length) {
      const work = h("div", { className: "ws-stack" }), show = kind => { for (const b of pick.children) b.setAttribute("aria-pressed", String(b.dataset.kind === kind)); importer(work, kind, may[kind], api, info); };
      const pick = h("div", { className: "actions", role: "group", "aria-label": "What to import" }, into.map(k => h("button", { type: "button", "data-kind": k, onclick: () => show(k) }, KINDS[k].name)));
      panel.append(...heading("Bring in a list", "From Excel or CSV. You see what each row will do before anything is saved."), into.length > 1 ? pick : null, work); show(into[0]);
    }
    if (may.downloads.length) downloads(panel, may.downloads, api, info, school);
    if (!into.length && !may.downloads.length) panel.append(h("p", { className: "empty" }, "Your role has no lists to import or download."));
  }

  /* ---------- importing ---------- */

  /* The rows of the first sheet that has the main column, matched to our columns. A list with no headings is read in the template's order. */
  function understand(sheets, kind) {
    const filled = sheets.filter(s => s.rows.length); if (!filled.length) throw new Error("There is nothing in that list.");
    const wanted = kind.fields.map(f => ({ ...f, required: kind.required.includes(f.key) }));
    for (const sheet of filled) { const m = Sheets.match(sheet, wanted); if (!m.missing.length) return { ...m, sheet: filled.length > 1 ? sheet.name : "" }; }
    const first = Sheets.match(filled[0], wanted);
    if (first.found.length) throw new Error("There is no column called " + first.missing.join(" or ") + ". Add it as the heading of the right column, or start from the template.");
    const rows = [{ line: 0, cells: kind.start.map(k => kind.fields.find(f => f.key === k).names[0]) }, ...filled[0].rows];
    return { ...Sheets.match({ rows }, wanted), sheet: filled.length > 1 ? filled[0].name : "", plain: kind.start.map(k => kind.fields.find(f => f.key === k).names[0].toLowerCase()) };
  }

  function importer(host, id, may, api, info) {
    const kind = KINDS[id], open = info.campuses.filter(c => c.status === "active"), result = h("div", { className: "ws-stack" }), names = kind.fields.filter(f => open.length > 1 || f.key !== "campus").map(f => f.names[0]);
    const line = status(), blank = type => button(type === "csv" ? "CSV template" : "Excel template", e => act(line, () => save(kind.name + " template", [{ name: kind.name, columns: names, rows: [] }], type), "Downloaded.", e.currentTarget), "quiet");
    const box = form({ keep: true, submit: "Check the list", done: "", fields: [
      { name: "file", label: "Excel or CSV file", type: "file", accept: ".xlsx,.csv,.tsv,.txt", hint: "Up to " + may.most.toLocaleString("en-NG") + " rows and 2 MB." },
      { name: "text", label: "Or paste rows from a spreadsheet", type: "textarea", rows: 4, max: 1_000_000, wide: true },
      ...(open.length > 1 ? [{ name: "campusId", label: "Campus, when a row doesn't say", type: "select", options: [["", "As each row says"], ...open.map(c => [c.id, c.name])] }] : []),
      ...(may.change ? [{ name: "update", label: "Also change " + kind.all + " who are already here", type: "checkbox" }] : []),
      ...(id === "staff" ? [{ name: "renew", label: "Make new codes for people invited but not joined", type: "checkbox" }] : [])
    ], onsubmit: async v => {
      result.replaceChildren(); const file = box.inputs.file.files[0]; if (!file && !v.text.trim()) throw new Error("Choose a file or paste some rows.");
      const list = understand(await Sheets.read(file || v.text), kind); if (!list.rows.length) throw new Error("There are headings but no rows under them.");
      const body = { rows: list.rows, update: v.update === true, campusId: v.campusId || "", ...(id === "staff" ? { renew: v.renew === true } : {}) };
      preview(result, id, await api("import-" + id, "POST", body), body, list, api, box);
    } });
    // A new file or a changed tick means the preview below no longer matches.
    box.addEventListener("input", () => result.replaceChildren());
    host.replaceChildren(h("p", { className: "help" }, id === "staff" && !document.body.classList.contains("sb-here") ? "New people get an invite code to join with. People who are already here are left alone unless you say otherwise." : (id === "staff" ? "People" : "Students") + " who are already here are left alone unless you say otherwise. Blank cells never remove anything."),
      h("div", { className: "actions" }, blank("xlsx"), blank("csv")), line.el,
      more("What goes in each column", h("div", { className: "table-wrap", tabIndex: 0, role: "region", "aria-label": "Columns" }, h("table", { className: "ws-table" }, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Column"), h("th", { scope: "col" }, "Example"))), h("tbody", {}, kind.fields.filter(f => names.includes(f.names[0])).map(f => h("tr", {}, h("td", {}, f.names[0] + (kind.required.includes(f.key) || f.key === "fullName" && id === "students" ? " (needed)" : "")), h("td", {}, kind.example[kind.fields.indexOf(f)] || (f.key === "role" ? "Teacher, if left blank" : "Can be blank")))))))),
      box, result);
  }

  function preview(host, id, report, body, list, api, box) {
    const kind = KINDS[id], { counts } = report, line = status(), saving = counts.add + counts.change, shown = h("div", { className: "ws-stack" });
    const about = r => [r.changes.map(c => h("span", { className: "ws-block" }, c.field + ": " + (c.from ? c.from + " → " : "") + c.to)), r.note ? h("span", { className: r.action === "problem" ? "field-error ws-block" : "help ws-block" }, r.note) : null].flat().filter(Boolean);
    const flagged = report.rows.filter(r => r.note && r.action === "add"), views = [["", "Every row", report.rows], ["problem", "Problems", report.rows.filter(r => r.action === "problem")], ["flag", "Possible repeats and notes", flagged], ...["add", "change", "same", "skip"].map(a => [a, DOES[a], report.rows.filter(r => r.action === a)])].filter(([, , rows]) => rows.length);
    const draw = (view, most = 100) => { const rows = views.find(([v]) => v === view)[2]; shown.replaceChildren(table([["Row", r => String(r.line), { num: true }], [kind.key === "Email" ? "Person" : "Student", r => [h("strong", { className: "ws-block" }, r.name || "No name"), r.key]], ["What happens", r => [K.tag(DOES[r.action], r.action === "problem" ? "bad" : r.action === "add" || r.action === "change" ? "accent" : undefined), ...about(r)]]], rows.slice(0, most), { caption: "What each row will do" }),
      rows.length > most ? h("div", { className: "actions" }, h("span", { className: "help" }, "Showing " + most + " of " + many(rows.length, "row") + "."), button("Show 200 more", () => draw(view, most + 200), "quiet")) : ""); };
    const pick = h("select", { onchange: () => draw(pick.value) }, views.map(([v, label, rows]) => h("option", { value: v }, label + " (" + rows.length + ")")));
    const problems = () => K.saveCsv("problems-" + id, [["Row", kind.key, "Name", "Problem"], ...views.find(([v]) => v === "problem")[2].map(r => [r.line, r.key, r.name, r.note])]);
    const notes = [list.sheet && "Read from the sheet “" + list.sheet + "”.", list.plain && "No headings were found, so the columns were read as: " + list.plain.join(", ") + ".", list.ignored.length && "Columns not used: " + list.ignored.join(", ") + "."].filter(Boolean);
    const go = counts.problem || !saving ? null : h("button", { type: "button", className: "primary", onclick: e => act(line, async () => {
      const done = await api("import-" + id, "POST", { ...body, mark: report.mark }); box.reset(); delete box.dataset.unsaved; finished(host, id, done);
    }, "", e.currentTarget) }, "Save " + many(saving, kind.one, kind.all));
    const top = h("h3", { tabIndex: -1 }, "Check before saving");
    host.replaceChildren(top, h("p", { className: counts.problem ? "notice" : "help" }, counts.problem ? many(counts.problem, "row has a problem", "rows have a problem") + ". Nothing has been saved. Fix the file and check it again." : saving ? "Nothing has been saved yet." : "Nothing to save: every row is already here."),
      stats(["add", "change", "same", "skip", "problem"].filter(a => counts[a]).map(a => [DOES[a], counts[a]])), ...notes.map(n => h("p", { className: "help" }, n)),
      h("div", { className: "actions" }, [go, counts.problem ? button("Download the problems", problems) : null].filter(Boolean)), line.el, h("label", { className: "field" }, "Show", pick), shown);
    if (counts.problem) pick.value = "problem"; draw(pick.value); top.focus();
  }

  function finished(host, id, done) {
    const kind = KINDS[id], { add, change } = done.counts, top = h("h3", { tabIndex: -1 }, "Saved"), parts = [add && many(add, kind.one, kind.all) + (id === "staff" && !done.joined ? " invited" : " added"), change && many(change, kind.one, kind.all) + " changed"].filter(Boolean);
    const codes = done.invites ?? [], line = status();
    host.replaceChildren(top, h("p", {}, parts.join(", ") + "."), ...(codes.length ? [h("p", { className: "notice" }, "Download these codes now: they are shown only once, and stop working on " + date(done.expiresAt) + ". Give each person their own. They open " + location.origin + "/school, sign in with that email, choose Join a school and enter the code."),
      h("div", { className: "actions" }, button("Download the codes", e => act(line, () => save("staff invite codes", [{ name: "Invite codes", columns: ["Name", "Email", "Code"], rows: codes.map(c => [c.name, c.email, c.code]) }], "xlsx"), "Downloaded.", e.currentTarget), "primary")), line.el,
      table([["Name", c => c.name || "–"], ["Email", c => c.email], ["Code", c => h("code", {}, c.code)]], codes, { caption: "Invite codes" })] : []));
    top.focus();
  }

  /* ---------- downloads ---------- */

  function downloads(panel, list, api, info, school) {
    const line = status(), terms = info.sessions.flatMap(s => s.terms.map(t => [t.id, t.name + ", " + s.name])), needsTerm = d => d.term && !terms.length;
    const term = h("select", {}, terms.map(([id, name]) => h("option", { value: id, selected: id === info.currentTerm?.id }, name))), type = h("select", {}, [["xlsx", "Excel"], ["csv", "CSV"]].map(([v, t]) => h("option", { value: v }, t)));
    /* A long list comes a page at a time. */
    async function fetchAll(d) {
      const rows = []; let after = "", part;
      do { part = await api("downloads/" + d.id + "?" + new URLSearchParams({ after, ...(d.term ? { termId: term.value } : {}) })); rows.push(...part.rows); after = part.next; if (after) line.say("Downloading " + d.name.toLowerCase() + ": " + many(rows.length, "row") + " so far…"); } while (after);
      return { name: d.name, term: part.term, columns: part.columns, rows };
    }
    const one = d => button("Download", e => act(line, async () => { const got = await fetchAll(d); await save(school.name + " " + d.name + " " + (got.term || K.today()), [got], type.value); return got; }, got => d.name + " downloaded: " + many(got.rows.length, "row") + ".", e.currentTarget), "quiet");
    const all = e => act(line, async () => { const sheets = []; for (const d of list) if (!needsTerm(d)) { line.say("Getting " + d.name.toLowerCase() + "…"); sheets.push(await fetchAll(d)); } await save(school.name + " records " + K.today(), sheets, "xlsx"); return sheets; }, sheets => "Downloaded one Excel file with " + many(sheets.length, "sheet") + ".", e.currentTarget);
    panel.append(...heading("Download records", "Only what your role can see. Keep these files private: they hold people's details. Each download is written in the activity log."),
      h("div", { className: "fields ws-fields" }, terms.length && list.some(d => d.term) ? h("label", { className: "field" }, "Term", term) : null, h("label", { className: "field" }, "File type", type)),
      table([["Records", d => d.name], ["Covers", d => needsTerm(d) ? "Add a term first" : d.term ? "The term chosen above" : "Everything"], ["", d => needsTerm(d) ? "" : one(d)]], list, { caption: "Records to download" }),
      list.length > 1 ? h("div", { className: "actions" }, button("Download everything in one Excel file", all, "primary")) : null, line.el);
  }

  window.GradePathImport = { tabs };
})();
