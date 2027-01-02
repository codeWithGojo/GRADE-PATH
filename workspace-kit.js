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
  /* A state is coloured by what it means, the same in every app: done, look at this, wrong, or going on now. "accent" asks for that choice too. */
  const MEANING = Object.entries({ good: "active approved accepted present paid published completed verified working registered right on joined answered confirmed in_use good", warn: "pending waiting reviewing late unpaid part_paid partly_paid to_pay not_published reversal_waiting under_review unverified grace due off", bad: "rejected refused overdue absent wrong suspended serious failed expired problem no_show", info: "open running writing scheduled submitted sensitive shared excused checked_in" })
    .reduce((all, [tone, list]) => { for (const word of list.split(" ")) all[word] = tone; return all; }, {});
  const tag = (text, tone) => h("span", { className: "tag", "data-tone": tone && tone !== "accent" ? tone : MEANING[String(text || "").toLowerCase().replace(/[ -]/g, "_")] || (tone ? "info" : null) }, words(text));
  /* A button that takes something away is red in every app, so it never looks like the next step. */
  const harms = text => /^(Suspend|Refuse|Reject|Remove|Delete|Withdraw|Unlink|Take away|Take down|Cancel (invoice|session|booking|plan))\b/.test(text);
  const button = (text, onclick, className = "") => h("button", { type: "button", className: harms(String(text)) ? (className.replace("primary", "") + " danger").trim() : className, onclick }, text);

  /* Line pictures for menus and messages, drawn at 24 by 24. */
  const ICONS = {
    home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z", people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6.5 6.5 0 0 1 3.5 5.5", teach: "M3 5h18v11H3zM8 20h8M12 16v4M7 9h6M7 12h4", results: "M4 20V4M4 20h16M8 16v-5M13 16V7M18 16V9",
    exam: "M7 3h10v18H7zM10 8h4M10 12h4M10 16h2", money: "M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 9v6M18 9v6", papers: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6", staff: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0", talk: "M4 5h16v11H10l-5 4v-4H4z", school: "M3 21h18M5 21V10l7-6 7 6v11M10 21v-5h4v5",
    settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4M8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4", growth: "M3 17l6-6 4 4 8-9M15 6h6v6", screens: "M3 4h8v6H3zM13 4h8v6h-8zM3 14h8v6H3zM13 14h8v6h-8z", megaphone: "M4 10v4h3l9 5V5L7 10zM19 9a4 4 0 0 1 0 6", pulse: "M3 12h4l3-8 4 16 3-8h4", clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2", pin: "M9 3h6l-1 7 4 4H6l4-4zM12 14v7",
    success: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M8 12l3 3 5-6", error: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v6M12 16.5v.01", info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 11v6M12 7.5v.01"
  };
  function icon(name, size = 20) {
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
    for (const [key, value] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.75, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(key, value);
    path.setAttribute("d", ICONS[name] || ICONS.info); svg.append(path); return svg;
  }

  /* A phone number or email someone can press. Anything that isn't one stays as text. */
  const phone = value => { const text = String(value || "").trim(), digits = text.replace(/[^\d+]/g, ""); return /^\+?\d{7,15}$/.test(digits) ? h("a", { className: "reach", href: "tel:" + digits }, text) : text || "–"; };
  const email = value => { const text = String(value || "").trim(); return /^[^\s@<>"?&]+@[^\s@<>"?&]+$/.test(text) && !text.endsWith(".invalid") ? h("a", { className: "reach", href: "mailto:" + text }, text) : text || "–"; };
  const reach = (...values) => (list => list.length ? list.flatMap((v, i) => [i ? " · " : "", v.includes("@") ? email(v) : /\d{5}/.test(v.replace(/\D/g, "")) ? phone(v) : v]) : ["–"])(values.filter(Boolean));

  /* ---------- messages that outlive the place they were said in ---------- */
  let shelf = null;
  /* Success goes by itself; an error stays until it is closed. Pointing at one, or moving to it, holds it. */
  function toast(text, tone = "success") {
    if (!text) return;
    if (!shelf) { shelf = h("div", { className: "toasts", role: "region", "aria-label": "Messages" }); shelf.setAttribute("popover", "manual"); document.body.append(shelf); }
    for (const old of [...shelf.children]) if (old.dataset.text === text || shelf.children.length > 2) old.remove();
    const box = h("div", { className: "toast", role: tone === "error" ? "alert" : "status", "data-tone": tone, "data-text": text }, icon(tone === "error" ? "error" : tone === "success" ? "success" : "info"), h("p", {}, text), h("button", { type: "button", "aria-label": "Close this message", onclick: () => close() }, "×"));
    let timer; const gone = () => { box.remove(); if (!shelf.children.length) shelf.hidePopover?.(); }, close = () => { clearTimeout(timer); const out = window.GradePathMotion?.close(box, 8); if (out) out.then(gone); else gone(); }, wait = () => { if (tone !== "error") timer = setTimeout(close, 5000 + text.length * 40); };
    for (const hold of ["pointerenter", "focusin"]) box.addEventListener(hold, () => clearTimeout(timer)); for (const go of ["pointerleave", "focusout"]) box.addEventListener(go, wait);
    /* Shown again each time, so it is above any dialog opened since. */
    if (shelf.showPopover) { if (shelf.matches(":popover-open")) shelf.hidePopover(); shelf.showPopover(); }
    shelf.append(box); wait();
  }
  /* A result is said beside its button. If the page is redrawn or that place is off the screen, it is said as a toast instead: once, never both for long. */
  function follow(el, text, tone) {
    let left = 12;
    const look = () => {
      const at = el.isConnected && el.getClientRects()[0], seen = at && at.bottom > 0 && at.top < innerHeight;
      if (seen && el.textContent !== text) return; // something newer was said there
      if (!seen) toast(text, tone); else if (--left) setTimeout(look, 250);
    };
    setTimeout(look, 120);
  }

  /* Says something on a line that is already part of the page. If the line is out of sight, the message comes to the person. */
  function tell(el, text, tone = "") {
    el.textContent = text; el.dataset.tone = tone;
    if (text && tone && el.getClientRects().length) follow(el, text, tone);
  }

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
    try { const result = (await work()) ?? true, text = (typeof done === "function" ? done(result) : done) || ""; line.say(text, "success"); if (text) follow(line.el, text, "success"); return result; } // undefined means it failed
    catch (error) { line.say(error.message, "error"); follow(line.el, error.message, "error"); return undefined; }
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
  /* Grey shapes for a page that is still loading, in the shape of what is coming: skeleton("table"), skeleton("stats", "chart")… */
  const SHAPES = { head: [1, 2], stats: [4, 2], table: [7, 4], list: [5, 2], form: [4, 2], cards: [3, 3], chart: [1, 12], button: [1, 1] };
  const skeleton = (...shapes) => h("div", { className: "sk ws-skeleton", "aria-hidden": "true" }, (shapes.length ? shapes : ["head", "table"]).map(name => h("div", { className: "sk-" + name }, name === "head" || name === "button" ? Array.from({ length: SHAPES[name][1] }, () => h("i")) : Array.from({ length: SHAPES[name][0] }, () => h("span", {}, Array.from({ length: SHAPES[name][1] }, () => h("i")))))));
  /* Draws it only if the wait is long enough to notice, so quick pages don't flash. Returns a way to call it off. */
  function waiting(host, ...shapes) { const was = [...host.childNodes], timer = setTimeout(() => { if (was.length === host.childNodes.length && was.every((node, i) => node === host.childNodes[i])) host.replaceChildren(skeleton(...shapes)); }, 150); /* never over what has been drawn since */ return () => clearTimeout(timer); }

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
    const go = h("button", { type: "submit", className: filter ? "" : harms(submit) ? "danger" : "primary" }, submit);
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
        h("tbody", { onclick: openRow }, list.map(row => opening(h("tr", { "data-record": record?.(row) }, columns.map(([, cell, o]) => { const value = cell(row); return h("td", { className: o?.num ? "num" : "" }, Array.isArray(value) ? value : [value === false ? "" : value ?? ""]); })))))));
  }
  /* A row whose only control is Open opens from anywhere on it. Other controls and selected text are left alone. */
  const CONTROLS = "a, button, input, select, textarea, label, summary";
  function opening(row) { const all = row.querySelectorAll(CONTROLS); row.toggleAttribute("data-opens", all.length === 1 && /^(Open|View)\b/.test(all[0].textContent)); return row; }
  function openRow(event) {
    const row = event.target.closest("tr[data-opens]");
    if (row && !event.target.closest(CONTROLS) && !String(window.getSelection())) row.querySelector("a, button").click();
  }
  const stats = list => h("dl", { className: "ws-stats" }, list.filter(Boolean).map(([label, value, note]) => h("div", {}, h("dt", {}, label), h("dd", {}, String(value)), note ? h("dd", { className: "help" }, note) : null)));
  const more = (summary, ...body) => h("details", { className: "ws-more" }, h("summary", {}, summary), ...body);
  const heading = (text, help) => [h("h3", {}, text), help ? h("p", { className: "help" }, help) : null].filter(Boolean);

  /* Tabs that load when opened. items: [{ id, label, render: async (panel, reload) => {} }]. Arrow keys move between tabs. */
  function tabs(host, items, name, first, onopen) {
    const list = h("div", { className: "ws-tabs", role: "tablist", "aria-label": name }), panel = h("div", { className: "ws-panel", role: "tabpanel", tabIndex: -1 });
    let open = null, turn = 0;
    const prefix = "ws-" + name.toLowerCase().replace(/[^a-z]+/g, "-") + "-";
    panel.id = prefix + "panel";
    /* Phones scroll the tab bar sideways: keep the open tab in sight without moving the page. */
    function reveal(tab) { const bar = list.getBoundingClientRect(), at = tab.getBoundingClientRect(); if (at.left < bar.left || at.right > bar.right) list.scrollLeft += at.left - bar.left - (bar.width - at.width) / 2; }
    async function show(id) {
      const moved = open !== id; open = id; const mine = ++turn; onopen?.(id);
      for (const b of list.children) { const on = b.dataset.tab === id; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; if (on) reveal(b); }
      panel.setAttribute("aria-labelledby", prefix + id);
      panel.setAttribute("aria-busy", "true"); const calm = moved ? waiting(panel, ...(items.find(i => i.id === id).shape || [])) : null; // reloading the same tab keeps what is there
      const next = h("div", { className: "ws-stack" });
      next.append = (...parts) => Element.prototype.append.apply(next, parts.flat().filter(Boolean)); // skip parts a role doesn't see
      try { await items.find(i => i.id === id).render(next, () => show(id)); }
      catch (error) { next.replaceChildren(h("p", { className: "status", role: "alert", "data-tone": "error" }, error.message), button("Try again", () => show(id))); }
      calm?.();
      if (mine !== turn) return; // a later tab was opened while this one loaded
      panel.replaceChildren(next); panel.removeAttribute("aria-busy");
      if (moved) window.GradePathMotion?.page(next);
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

  /* ---------- the copyright line, and GradePath's own contacts ---------- */
  /* Shown at the foot of every app once they are filled in. Leave one empty to hide it. */
  const CONTACT = { email: "", phone: "" };
  for (const el of document.querySelectorAll("[data-year]")) el.textContent = String(new Date().getFullYear());
  for (const el of document.querySelectorAll("[data-contact]")) if (CONTACT.email || CONTACT.phone) el.replaceChildren("· ", ...reach(CONTACT.email, CONTACT.phone));

  window.GradePathKit = { tell, icon, phone, email, reach, toast, follow, waiting, bars, unsaved, skeleton, printOnly, levels, levelName, h, api, money, when, date, today, percent, words, tag, button, status, act, form, table, stats, more, heading, tabs, secret, onPage, gate, openFile, saveCsv, fileButtons };
})();
