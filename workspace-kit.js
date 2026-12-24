/* Shared pieces for the school, student, CBT centre and plan screens: requests, forms, tables, tabs and files.
   Text always goes in as text, never as HTML, so nothing a person types can run as code. */
(function () {
  "use strict";

  /* h("p", { className: "help" }, "text", node…) */
  function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value === undefined || value === null) continue;
      if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
      else if (key in el && key !== "list") el[key] = value;
      else el.setAttribute(key, value);
    }
    el.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
    return el;
  }

  async function api(path, method = "GET", data) {
    let response;
    try {
      response = await fetch("/api" + path, { method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(40_000), headers: data ? { "Content-Type": "application/json" } : undefined, body: data ? JSON.stringify(data) : undefined });
    } catch { throw Object.assign(new Error("No connection. Check your internet and try again."), { status: 0 }); }
    let result = {};
    try { result = await response.json(); } catch { /* not JSON */ }
    if (!response.ok) throw Object.assign(new Error(result.error || "GradePath couldn't complete that."), { status: response.status, confirm: result.confirm === true });
    return result;
  }

  const money = kobo => (kobo < 0 ? "−" : "") + "₦" + (Math.abs(Number(kobo || 0)) / 100).toLocaleString("en-NG", { minimumFractionDigits: kobo % 100 ? 2 : 0, maximumFractionDigits: 2 });
  const when = ms => ms ? new Date(ms).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : "";
  const date = value => value ? new Date(typeof value === "string" ? value + "T12:00:00" : value).toLocaleDateString("en-NG", { dateStyle: "medium" }) : "";
  const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };
  const percent = value => value === null || value === undefined ? "–" : value + "%";
  const words = value => { const s = String(value || "").replace(/[_-]/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); };
  const tag = (text, tone) => h("span", { className: "tag", "data-tone": tone }, words(text));
  const button = (text, onclick, className = "") => h("button", { type: "button", className, onclick }, text);

  /* A named status line, announced to screen readers. */
  function status() {
    const el = h("p", { className: "status", role: "status" });
    return { el, say(text, tone = "") { el.textContent = text; el.dataset.tone = tone; } };
  }

  /* Runs an action once: buttons can't be pressed twice while it works, and errors land in the status line. */
  async function act(line, work, done, trigger) {
    if (trigger?.getAttribute("aria-busy") === "true") return undefined;
    trigger?.setAttribute("aria-busy", "true");
    line.say("Working…");
    try { const result = (await work()) ?? true; line.say(typeof done === "function" ? done(result) : done || "", "success"); return result; } // undefined means it failed
    catch (error) { line.say(error.message, "error"); return undefined; }
    finally { trigger?.removeAttribute("aria-busy"); }
  }

  function readFile(file) {
    if (file.size > 2_097_152) return Promise.reject(new Error("Choose a file up to 2 MB."));
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, data: String(reader.result).split(",")[1] || "" });
      reader.onerror = () => reject(new Error("That file couldn't be read."));
      reader.readAsDataURL(file);
    });
  }
  function openFile({ name, mime, data }) {
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0)), url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    h("a", { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  /* Saves a list as a spreadsheet file. Text that starts like a formula gets an apostrophe, so a spreadsheet shows it instead of running it. */
  function saveCsv(name, rows) {
    const cell = v => { const s = String(v ?? ""), safe = typeof v !== "number" && /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return '"' + safe.replace(/"/g, '""') + '"'; };
    const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
    h("a", { href: url, download: name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".csv" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  const fileButtons = (files, load, line) => files.map(f => button("Download " + (f.label || f.name), event => act(line, async () => openFile(await load(f.id)), "Downloaded.", event.currentTarget), "quiet"));

  let errors = 0;
  /* Something typed into a form on screen and not saved yet. */
  const unsaved = () => [...document.querySelectorAll("[data-unsaved], .ac-score[data-dirty='1']")].some(f => f.getClientRects().length);
  window.addEventListener("beforeunload", event => { if (unsaved()) event.preventDefault(); });
  /* Grey bars for a page that is still loading. */
  const skeleton = () => h("div", { className: "ws-skeleton", "aria-hidden": "true" }, Array.from({ length: 7 }, () => h("i")));

  /* Sorting a list by a column: numbers, money and dates by value, the rest as words. */
  function sorter(body, th, at) {
    const down = th.getAttribute("aria-sort") === "ascending", all = [...body.rows].map(row => [row, row.cells[at].innerText.trim().split("\n")[0]]);
    const number = t => /^[−-]?₦?[\d,]+(\.\d+)?%?$/.test(t) ? Number(t.replace("−", "-").replace(/[₦,%]/g, "")) : NaN, day = t => /\b\d{4}\b/.test(t) ? Date.parse(t.replace(/,.*$/, "")) : NaN;
    const filled = all.filter(([, t]) => t && t !== "–"), kind = [number, day].find(f => filled.length && filled.every(([, t]) => !Number.isNaN(f(t))));
    const rank = kind ? (a, b) => kind(a) - kind(b) : (a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
    all.sort(([, a], [, b]) => { const none = t => !t || t === "–"; return none(a) || none(b) ? none(a) - none(b) : down ? rank(b, a) : rank(a, b); });
    for (const other of th.parentNode.children) other.removeAttribute("aria-sort");
    th.setAttribute("aria-sort", down ? "descending" : "ascending"); body.append(...all.map(([row]) => row));
  }

  /* filter: true makes one row of fields for searching a list.
     fields: { name, label, type, options: [[value, text]], value, required, max, min, step, hint, multiple, rows, accept }.
     submit gets { name: value }; datetime-local gives milliseconds, file gives { name, data } or undefined. */
  function form({ fields, submit, onsubmit, className = "", keep = false, filter = false, done = "Saved." }) {
    const inputs = {}, line = status();
    const grid = h("div", { className: "fields ws-fields" }, fields.map(f => {
      const common = { name: f.name, required: Boolean(f.required), disabled: Boolean(f.disabled) };
      let input;
      if (f.type === "select") input = h("select", { ...common, multiple: Boolean(f.multiple), size: f.multiple ? Math.min(8, Math.max(3, f.options.length)) : undefined }, f.options.map(([value, text]) => h("option", { value, selected: f.multiple ? (f.value || []).includes(value) : String(f.value ?? "") === String(value) }, text)));
      else if (f.type === "textarea") input = h("textarea", { ...common, rows: f.rows || 4, maxLength: f.max || 5000, value: f.value ?? "", placeholder: f.placeholder });
      else if (f.type === "checkbox") input = h("input", { ...common, type: "checkbox", checked: Boolean(f.value) });
      else input = h("input", { ...common, type: f.type || "text", autocomplete: f.autocomplete || "", value: f.type === "file" ? undefined : f.value ?? "", maxLength: ["text", "email", "tel", undefined].includes(f.type) ? f.max || 200 : undefined, min: f.min, max: f.type && f.max !== undefined ? f.max : undefined, step: f.step, accept: f.accept, placeholder: f.placeholder, autocomplete: f.autocomplete || "off", inputMode: f.inputMode });
      inputs[f.name] = input;
      if (f.type === "checkbox") return h("label", { className: "ws-check" }, input, " ", f.label);
      return h("label", { className: "field" + (f.wide ? " ws-wide" : "") }, f.label, input, f.hint ? h("span", { className: "help" }, f.hint) : null);
    }));
    /* What is wrong is said next to the field: as they leave it, and for every field when they press the button. */
    const check = (f, input) => {
      const bad = !input.checkValidity(), id = input.getAttribute("aria-describedby"), old = id && document.getElementById(id);
      if (!bad) { old?.remove(); input.removeAttribute("aria-invalid"); input.removeAttribute("aria-describedby"); return true; }
      const text = input.validity.valueMissing ? (f.type === "select" ? "Choose one." : f.type === "file" ? "Choose a file." : "Fill this in.") : input.validationMessage;
      if (old) old.textContent = text;
      else { const note = h("span", { className: "field-error", id: "field-error-" + ++errors }, text); input.after(note); input.setAttribute("aria-describedby", note.id); }
      input.setAttribute("aria-invalid", "true"); return false;
    };
    for (const f of fields) if (f.type !== "checkbox") {
      const input = inputs[f.name];
      input.addEventListener("blur", () => { if (input.value) check(f, input); });
      input.addEventListener("input", () => { if (input.getAttribute("aria-invalid")) check(f, input); });
    }
    const go = h("button", { type: "submit", className: filter ? "" : "primary" }, submit);
    const el = h("form", { className: "ws-form " + (filter ? "ws-filter " : "") + className, oninput: () => { if (!filter) el.dataset.unsaved = "true"; }, noValidate: true, onsubmit: async event => {
      event.preventDefault();
      const bad = fields.filter(f => f.type === "checkbox" ? !inputs[f.name].checkValidity() : !check(f, inputs[f.name]));
      if (bad.length) { const first = inputs[bad[0].name]; if (bad[0].type === "checkbox") first.reportValidity(); else first.focus(); line.say(bad.length === 1 ? "Check the marked field." : "Check the " + bad.length + " marked fields.", "error"); return; }
      await act(line, async () => {
        const values = {};
        for (const f of fields) {
          const i = inputs[f.name];
          values[f.name] = f.type === "checkbox" ? i.checked : f.multiple ? [...i.selectedOptions].map(o => o.value) : f.type === "file" ? (i.files[0] ? await readFile(i.files[0]) : undefined) : f.type === "datetime-local" ? (i.value ? new Date(i.value).getTime() : null) : i.value;
        }
        const result = await onsubmit(values, line);
        if (!keep) el.reset();
        delete el.dataset.unsaved;
        return result;
      }, result => typeof done === "function" ? done(result) : done, go);
    } }, grid, h("div", { className: "actions" }, go), line.el);
    return Object.assign(el, { inputs, line });
  }

  /* columns: [heading, row => text or node, { num: true }]. record(row) names each row, so search can show it.
     sort lets a column be sorted; leave it off where the order means something, as in a report. */
  function table(columns, list, { empty = "Nothing here yet.", caption, record, sort = false } = {}) {
    if (!list.length) return h("p", { className: "empty" }, empty);
    const sortable = sort && list.length > 2, head = (text, i) => sortable && text ? h("button", { type: "button", className: "ws-sort", title: "Sort by " + text.toLowerCase(), onclick: e => { const th = e.currentTarget.parentNode; sorter(th.closest("table").tBodies[0], th, i); } }, text) : text;
    return h("div", { className: "table-wrap", tabIndex: 0, role: "region", "aria-label": caption || columns[0][0] },
      h("table", { className: "ws-table" }, caption ? h("caption", { className: "sr-only" }, caption) : null,
        h("thead", {}, h("tr", {}, columns.map(([text, , o], i) => h("th", { scope: "col", className: o?.num ? "num" : "" }, head(text, i))))),
        h("tbody", {}, list.map(row => h("tr", { "data-record": record?.(row) }, columns.map(([, cell, o]) => { const value = cell(row); return h("td", { className: o?.num ? "num" : "" }, Array.isArray(value) ? value : [value === false ? "" : value ?? ""]); }))))));
  }
  const stats = list => h("dl", { className: "ws-stats" }, list.filter(Boolean).map(([label, value, note]) => h("div", {}, h("dt", {}, label), h("dd", {}, String(value)), note ? h("dd", { className: "help" }, note) : null)));
  const more = (summary, ...body) => h("details", { className: "ws-more" }, h("summary", {}, summary), ...body);
  const heading = (text, help) => [h("h3", {}, text), help ? h("p", { className: "help" }, help) : null].filter(Boolean);

  /* Tabs that load when opened. items: [{ id, label, render: async (panel, reload) => {} }]. Arrow keys move between tabs. */
  function tabs(host, items, name, first) {
    const list = h("div", { className: "ws-tabs", role: "tablist", "aria-label": name }), panel = h("div", { className: "ws-panel", role: "tabpanel", tabIndex: -1 });
    let open = null, turn = 0;
    const prefix = "ws-" + name.toLowerCase().replace(/[^a-z]+/g, "-") + "-";
    panel.id = prefix + "panel";
    /* Phones scroll the tab bar sideways: keep the open tab in sight without moving the page. */
    function reveal(tab) { const bar = list.getBoundingClientRect(), at = tab.getBoundingClientRect(); if (at.left < bar.left || at.right > bar.right) list.scrollLeft += at.left - bar.left - (bar.width - at.width) / 2; }
    async function show(id) {
      open = id; const mine = ++turn;
      for (const b of list.children) { const on = b.dataset.tab === id; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; if (on) reveal(b); }
      panel.setAttribute("aria-labelledby", prefix + id);
      panel.setAttribute("aria-busy", "true"); if (!panel.children.length) panel.append(skeleton());
      const next = h("div", { className: "ws-stack" });
      next.append = (...parts) => Element.prototype.append.apply(next, parts.flat().filter(Boolean)); // skip parts a role doesn't see
      try { await items.find(i => i.id === id).render(next, () => show(id)); }
      catch (error) { next.replaceChildren(h("p", { className: "status", role: "alert", "data-tone": "error" }, error.message), button("Try again", () => show(id))); }
      if (mine !== turn) return; // a later tab was opened while this one loaded
      panel.replaceChildren(next); panel.removeAttribute("aria-busy");
    }
    list.append(...items.map(i => h("button", { type: "button", role: "tab", id: prefix + i.id, "data-tab": i.id, "aria-controls": panel.id, onclick: () => show(i.id) }, i.label)));
    list.addEventListener("keydown", event => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key], all = [...list.children], at = all.indexOf(document.activeElement);
      const next = step ? all[(at + step + all.length) % all.length] : event.key === "Home" ? all[0] : event.key === "End" ? all.at(-1) : null;
      if (next) { event.preventDefault(); next.focus(); next.click(); }
    });
    host.replaceChildren(list, panel);
    show((items.find(i => i.id === first) || items[0]).id);
    return { show, reload: () => show(open), current: () => open };
  }

  /* A one-time code shown once, with a copy button. */
  function secret(title, code, note) {
    const line = status();
    return h("div", { className: "notice ws-code" }, h("strong", {}, title), h("code", {}, code), button("Copy", event => act(line, () => navigator.clipboard.writeText(code), "Copied.", event.currentTarget)), h("p", { className: "help" }, note), line.el);
  }

  /* Runs `load` when the page is on screen and the session is known, and again after signing in or out.
     The session is also announced when a lost connection returns. That must not redraw a page someone is using, such as a mock being written. */
  function onPage(page, load, { session = true } = {}) {
    const section = document.getElementById(page);
    let done = false, who, offline = false;
    const ready = () => { if (section && !section.hidden && !done && location.protocol !== "file:") { done = true; offline = !navigator.onLine; load(); } };
    // Public pages (applying, sitting an exam) must not redraw while someone is using them.
    if (session) window.addEventListener("gradepath-session", event => {
      const id = event.detail?.account?.id ?? null;
      if (done && !offline && (id === who || event.detail?.online === false)) return;
      who = event.detail?.online === false ? undefined : id; done = false; ready();
    });
    if (section) new MutationObserver(ready).observe(section, { attributes: true, attributeFilter: ["hidden"] });
    ready();
  }
  /* What to show when the server says no: sign in, not switched on, or the message. */
  const gate = (error, signIn) => error.status === 401 ? [h("p", { className: "help" }, signIn), h("a", { className: "button primary", href: "#account" }, "Sign in")]
    : [h("p", { className: "notice" }, error.status === 503 ? "This needs a school or centre account, which isn't available on this site. Your study tools work without one." : error.message)];

  /* Class levels, by kind of institution. "OTHER" is always offered. */
  const LEVELS = [["PRY1", "Primary 1"], ["PRY2", "Primary 2"], ["PRY3", "Primary 3"], ["PRY4", "Primary 4"], ["PRY5", "Primary 5"], ["PRY6", "Primary 6"], ["JSS1", "JSS 1"], ["JSS2", "JSS 2"], ["JSS3", "JSS 3"], ["SS1", "SS 1"], ["SS2", "SS 2"], ["SS3", "SS 3"],
    ["100L", "100 level"], ["200L", "200 level"], ["300L", "300 level"], ["400L", "400 level"], ["500L", "500 level"], ["600L", "600 level"], ["ND1", "ND 1"], ["ND2", "ND 2"], ["HND1", "HND 1"], ["HND2", "HND 2"], ["NCE1", "NCE 1"], ["NCE2", "NCE 2"], ["NCE3", "NCE 3"], ["OTHER", "Other"]];
  const LEVELS_OF = { primary: /^PRY/, secondary: /^J?SS/, combined: /^(PRY|J?SS)/, university: /L$/, polytechnic: /^H?ND/, college_of_education: /^NCE/ };
  const levels = kind => LEVELS.filter(([value]) => value === "OTHER" || (LEVELS_OF[kind] || /./).test(value));
  const levelName = value => LEVELS.find(([v]) => v === value)?.[1] ?? value;

  /* Prints one part of the page and leaves the rest off the paper. */
  function printOnly(box) {
    box.classList.add("ac-print-target"); document.body.classList.add("ac-printing");
    window.addEventListener("afterprint", () => { document.body.classList.remove("ac-printing"); box.classList.remove("ac-print-target"); }, { once: true });
    window.print();
  }

  /* One measure, one bar for each month or term: [{ label, short, value, text, now }], where a null value means nothing was recorded.
     The line above the bars reads out the one you point at, tap or move to with the arrow keys. */
  function bars(name, points, { max, ends, by = "term" } = {}) {
    const top = max || Math.max(1, ...points.map(p => p.value || 0)), say = p => p.label + ": " + p.text + (p.now ? " so far" : ""), out = h("p", { className: "bars-now" }, say(points.at(-1)));
    const all = points.map((p, i) => { const b = h("button", { type: "button", className: "bar", tabIndex: i === points.length - 1 ? 0 : -1, "aria-label": say(p) }, h("span", { className: "bar-fill" })); b.firstChild.style.height = (p.value ? Math.max(2, p.value / top * 100) : 0) + "%"; b.firstChild.hidden = !p.value; if (p.now) b.dataset.now = "";
      const show = () => { out.textContent = say(p); }; b.addEventListener("pointerenter", show); b.addEventListener("focus", show); b.addEventListener("click", show);
      b.addEventListener("keydown", e => { const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: points.length - 1 }[e.key]; if (to === undefined || !all[to]) return; e.preventDefault(); b.tabIndex = -1; all[to].tabIndex = 0; all[to].focus(); }); return b; });
    const plot = h("div", { className: "bars", role: "group", "aria-label": name + " by " + by }, all); plot.addEventListener("pointerleave", () => { out.textContent = say(points.at(-1)); });
    return h("section", { className: "chart" }, h("h3", {}, name), out, plot, h("div", { className: "bars-ends", "aria-hidden": "true" }, h("span", {}, points[0].short), h("span", {}, ends), h("span", {}, points.at(-1).short)));
  }

  window.GradePathKit = { bars, unsaved, skeleton, printOnly, levels, levelName, h, api, money, when, date, today, percent, words, tag, button, status, act, form, table, stats, more, heading, tabs, secret, onPage, gate, openFile, saveCsv, fileButtons };
})();
