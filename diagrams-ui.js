/* Diagram generator (/diagrams): an outline or a study note becomes a labelled diagram to explore, step through, save and export. */
(function () {
  "use strict";
  const host = document.getElementById("diagrams-host"), S = window.GradePathStudy, D = window.GradePathDiagrams, GP = window.GP, Kit = window.GradePathKit;
  if (!host || !S || !D) return;
  const { h, button, status } = Kit;
  let graph = null, full = null, view = null, picked = "", at = -1, source = "yours", savedId = "";
  const type = h("select", { onchange: () => { if (outline.value.trim()) make(); } }, Object.entries(D.TYPES).map(([id, name]) => h("option", { value: id }, name)));
  const outline = h("textarea", { rows: 9, maxLength: 6000, spellcheck: true, placeholder: "# Water cycle\nEvaporation -> Condensation: water vapour rises\nCondensation -> Rain\nRain -> Evaporation" }), course = h("input", { maxLength: 60, placeholder: "CSC 301", autocomplete: "off" }), topic = h("input", { maxLength: 120, placeholder: "How a compiler works" });
  const line = status(), out = h("div", { className: "st-stack" }), ai = h("div", { className: "st-stack" }), box = h("div", { className: "st-view", tabIndex: 0, role: "region", "aria-label": "Diagram. Arrow keys move it, plus and minus zoom." }), about = h("div", { className: "st-about", role: "status" });
  const css = name => getComputedStyle(document.body).getPropertyValue(name).trim(), colours = () => ({ ink: css("--ink"), muted: css("--muted"), line: css("--line-strong"), fill: css("--surface"), soft: css("--accent-soft"), accent: css("--accent"), onAccent: css("--on-accent") });
  const PAPER = { ink: "#0f1b2d", muted: "#55627a", line: "#8794a8", fill: "#ffffff", soft: "#eef3ff", accent: "#1f4fd1", onAccent: "#ffffff" };

  function make(from = "yours") {
    try { full = graph = D.parse(outline.value, type.value); } catch (error) { line.say(error.message, "error"); return false; }
    source = from; picked = ""; at = -1; line.say("Drawn. Press any box to see what it means.", "success"); draw(); return true;
  }
  /* Zooming and moving change the part of the drawing in view, so words stay sharp. */
  function look() { box.firstElementChild?.setAttribute("viewBox", [view.x, view.y, view.w, view.h].join(" ")); }
  function fit() { const v = D.layout(graph).view, wide = box.clientWidth || 800, tall = box.clientHeight || 500, k = Math.max(v.w / wide, v.h / tall, 1 / 1.4); view = { w: wide * k, h: tall * k }; view.x = v.x - (view.w - v.w) / 2; view.y = v.y - (view.h - v.h) / 2; look(); }
  function zoom(k, px = .5, py = .5) { const w = view.w * k; if (w < 120 || w > 9000) return; view.x += (view.w - w) * px; view.y += (view.h - view.h * k) * py; view.w = w; view.h *= k; look(); }
  box.addEventListener("wheel", event => { if (!event.ctrlKey) return; event.preventDefault(); const r = box.getBoundingClientRect(); zoom(event.deltaY > 0 ? 1.12 : .89, (event.clientX - r.left) / r.width, (event.clientY - r.top) / r.height); }, { passive: false });
  const fingers = new Map(); let gap = 0, dragged = false;
  const apart = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  box.addEventListener("pointerdown", event => { fingers.set(event.pointerId, { x: event.clientX, y: event.clientY }); dragged = false; if (fingers.size === 2) gap = apart(); });
  box.addEventListener("pointermove", event => {
    const was = fingers.get(event.pointerId); if (!was) return; const now = { x: event.clientX, y: event.clientY }; if (Math.hypot(now.x - was.x, now.y - was.y) < 4 && !dragged) return; dragged = true; fingers.set(event.pointerId, now);
    if (fingers.size === 2) { const g = apart(); zoom(gap / g); gap = g; return; }
    if (event.pointerType === "touch") { view.x -= (now.x - was.x) * view.w / box.clientWidth; look(); return; } // up and down still scrolls the page
    view.x -= (now.x - was.x) * view.w / box.clientWidth; view.y -= (now.y - was.y) * view.h / box.clientHeight; look();
  });
  for (const end of ["pointerup", "pointercancel", "pointerleave"]) box.addEventListener(end, event => fingers.delete(event.pointerId));
  box.addEventListener("keydown", event => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]; if (d) { event.preventDefault(); view.x += d[0] * view.w * .1; view.y += d[1] * view.h * .1; look(); } else if (event.key === "+" || event.key === "=") zoom(.8); else if (event.key === "-") zoom(1.25); });
  S.press(box, "data-node", id => { if (!dragged) { at = -1; pick(id); } });

  function pick(id) {
    picked = id; const node = graph.nodes.find(n => n.id === id), order = D.order(graph), seen = at < 0 ? null : new Set(order.slice(0, at + 1)), name = x => graph.nodes.find(n => n.id === x).label;
    for (const el of box.querySelectorAll("[data-node]")) { el.setAttribute("aria-pressed", String(el.dataset.node === id)); el.classList.toggle("is-later", Boolean(seen && !seen.has(el.dataset.node))); }
    for (const el of box.querySelectorAll("[data-from]")) el.classList.toggle("is-later", Boolean(seen && !(seen.has(el.dataset.from) && seen.has(el.dataset.to))));
    if (!node) { about.replaceChildren(h("p", {}, "Press a box, or step through the diagram, to see what each part means.")); return; }
    const goes = graph.edges.filter(e => e.from === id), comes = graph.edges.filter(e => e.to === id), links = (list, end) => list.map(e => name(e[end]) + (e.label ? " (" + e.label + ")" : "")).join("; ");
    about.replaceChildren(h("strong", {}, (at < 0 ? "" : "Part " + (at + 1) + " of " + order.length + ": ") + node.label), h("p", {}, node.about || "No explanation was written for this part. Add one after a colon in the outline."), ...[comes.length ? h("p", { className: "st-note" }, "Comes from: " + links(comes, "from")) : null, goes.length ? h("p", { className: "st-note" }, "Leads to: " + links(goes, "to")) : null].filter(Boolean));
  }
  function walk(by) { const order = D.order(graph); at = Math.max(0, Math.min(order.length - 1, at + by)); pick(order[at]); }

  async function png() {
    const text = D.svg(graph, PAPER, { plain: true }), picture = new Image(), v = D.layout(graph).view, k = Math.min(2, 4000 / Math.max(v.w, v.h));
    await new Promise((done, fail) => { picture.onload = done; picture.onerror = () => fail(new Error("The picture couldn't be made. Try SVG.")); picture.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text); });
    const canvas = h("canvas", { width: Math.round(v.w * k), height: Math.round(v.h * k) }); canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
    return new Promise((done, fail) => canvas.toBlob(blob => blob ? done(blob) : fail(new Error("The picture couldn't be made. Try SVG.")), "image/png"));
  }
  function draw() {
    const say = status(), name = S.file(graph.title), simple = D.simplify(graph);
    box.replaceChildren(S.drawing(D.svg(graph, colours(), { id: "dg" })));
    const act = (label, work, done) => button(label, event => Kit.act(say, work, done, event.currentTarget));
    out.replaceChildren(h("h2", { tabIndex: -1 }, graph.title), h("p", { className: "st-note" }, D.TYPES[graph.type] + ", " + graph.nodes.length + " parts. " + ({ ai: "The AI tutor wrote this outline. Check it against your textbook.", note: "Made from GradePath's draft study note.", example: "A GradePath example.", roadmap: "From the course roadmap. The order is GradePath's suggestion." }[source] || "Made from your outline.")),
      h("div", { className: "st-tools" }, button("Step through", () => walk(1), "primary"), button("Back a step", () => walk(-1)), button("Zoom in", () => zoom(.8)), button("Zoom out", () => zoom(1.25)), button("Fit", fit),
        simple !== graph ? button("Simplify", () => { graph = simple; at = -1; draw(); }) : null, graph !== full ? button("Show every part", () => { graph = full; at = -1; draw(); }) : null),
      h("div", { className: "st-two" }, h("div", { className: "st-canvas" }, box), h("div", { className: "st-stack" }, about,
        h("div", { className: "st-tools" }, act("Save", async () => { const item = S.keep({ ...(savedId ? { id: savedId } : { ref: "d:" + graph.type + ":" + graph.title.slice(0, 80) }), kind: "diagram", title: graph.title, course: course.value.trim(), topic: D.TYPES[full.type], data: { type: full.type, outline: outline.value, source } }); savedId = item.id; }, "Saved."),
          act("Download PNG", async () => GP.download(name + ".png", await png()), "Downloaded."), act("Download SVG", async () => GP.download(name + ".svg", new Blob([D.svg(graph, PAPER, { plain: true })], { type: "image/svg+xml" })), "Downloaded."),
          act("Share", async () => { const blob = await png(), picture = new File([blob], name + ".png", { type: "image/png" }); if (navigator.canShare?.({ files: [picture] })) { try { await navigator.share({ files: [picture], title: graph.title }); return "Shared."; } catch (error) { if (error.name === "AbortError") return "Not shared."; throw new Error("It couldn't be shared. Download it instead."); } } await navigator.clipboard.writeText(outline.value); return "This browser can't share pictures. The outline is copied, so you can paste it to a friend."; }, text => text)), say.el)));
    pick(""); requestAnimationFrame(fit);
  }
  function drawAi() {
    const why = S.ai.why();
    if (why) { ai.replaceChildren(h("p", { className: "st-note" }, why + " You can still draw from an outline, an example or any study note.")); return; }
    const write = fresh => Kit.act(line, async () => { if (!topic.value.trim()) throw new Error("Type what the diagram should show."); const r = await S.ai.ask({ mode: "diagram", type: type.value, question: topic.value.trim(), course: course.value.trim().slice(0, 24) }, { fresh }); outline.value = r.result.outline; savedId = ""; if (!make("ai")) throw new Error("The tutor's outline couldn't be drawn. Try again, or change the outline below."); }, "Drawn. Check it against your textbook.");
    ai.replaceChildren(h("label", { className: "field" }, "What should it show?", topic), h("div", { className: "actions" }, button("Write it with AI", () => write(false)), button("Write another version", () => write(true), "quiet")));
  }
  function load(text, kind, from, forCourse = "") { outline.value = text; type.value = kind; course.value = forCourse; savedId = ""; make(from); out.scrollIntoView({ block: "start" }); }

  S.page("diagrams", (asked, first) => {
    if (first) {
      host.replaceChildren(h("div", { className: "fields two" }, h("label", { className: "field" }, "Kind of diagram", type), h("label", { className: "field" }, "Course or subject (optional)", course)), ai,
        h("label", { className: "field" }, "Outline", outline, h("span", { className: "help" }, "One part on each line. Write A -> B for an arrow and add : and a few words to explain or label. Indent lines for a mind map.")),
        h("div", { className: "actions" }, button("Draw it", () => { savedId = ""; make(); }, "primary")), line.el,
        h("section", { className: "st-stack" }, h("h3", {}, "Examples to open and change"), h("div", { className: "st-chips" }, D.TEMPLATES.map(t => button(t.name, () => load(t.text, t.type, "example", t.course))))), out);
      drawAi(); window.addEventListener("gradepath-session", drawAi); window.addEventListener("gradepath-theme", () => { if (graph) draw(); }); window.addEventListener("resize", () => { if (graph && box.isConnected && !document.getElementById("diagrams").hidden) fit(); });
    }
    if (asked?.saved) { const item = S.saved("diagram").find(x => x.id === asked.saved); if (item?.data) { load(item.data.outline, item.data.type, item.data.source, item.course); savedId = item.id; } }
    else if (asked?.note) load(D.fromNote(asked.note), "mind", "note", asked.course || "");
    else if (asked?.outline) load(asked.outline, asked.type || "flow", asked.source || "yours", asked.course || "");
  });
})();
