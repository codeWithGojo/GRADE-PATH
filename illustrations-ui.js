/* Interactive illustrations (/illustrations). The pictures and their sums are in illustrations.js. */
(function () {
  "use strict";
  const host = document.getElementById("illustrations-host"), S = window.GradePathStudy, I = window.GradePathIllustrations, GP = window.GP, Kit = window.GradePathKit;
  if (!host || !S || !I) return;
  const { h, button } = Kit, calm = matchMedia("(prefers-reduced-motion: reduce)");
  let item = null, values = {}, picked = "", timer = 0, topics = null;
  const stage = h("div", { className: "ill-stage" }), say = h("p", { className: "ill-say", role: "status" }), about = h("div", { className: "st-about" }), controls = h("div", { className: "ill-controls" }), names = h("div", { className: "st-chips", role: "group", "aria-label": "Parts" }), links = h("div", { className: "actions" }), title = h("h2", { tabIndex: -1 }), intro = h("p", {}), picks = h("div", { className: "ill-pick", role: "group", "aria-label": "Choose an illustration" });

  function paint() {
    const drawn = item.draw(values), svg = S.drawing(drawn.svg);
    for (const el of svg.querySelectorAll("[data-part]")) { const p = item.parts.find(x => x.id === el.dataset.part); el.setAttribute("aria-pressed", String(el.dataset.part === picked)); el.setAttribute("aria-label", p?.name || ""); el.setAttribute("role", "button"); }
    svg.setAttribute("aria-label", item.title); stage.replaceChildren(svg); say.textContent = drawn.say;
  }
  function pick(id) {
    picked = id; const p = item.parts.find(x => x.id === id);
    for (const el of [...stage.querySelectorAll("[data-part]"), ...names.children]) el.setAttribute("aria-pressed", String(el.dataset.part === id));
    about.replaceChildren(...(p ? [h("strong", {}, p.name), h("p", {}, p.does), h("p", {}, p.about)] : [h("p", {}, "Press a part of the picture, or a name below, to see what it does.")]));
  }
  S.press(stage, "data-part", pick);
  const stop = () => { clearInterval(timer); timer = 0; const b = controls.querySelector("[data-play]"); if (b) b.textContent = "Play"; };
  function play() {
    if (timer) { stop(); return; }
    const c = item.controls.find(x => x.id === item.play), input = controls.querySelector(`[name="${c.id}"]`), jumps = Math.min(100, (c.max - c.min) / c.step), set = v => { values[c.id] = v; input.value = v; input.dispatchEvent(new Event("input")); };
    if (values[c.id] >= c.max) set(c.min);
    controls.querySelector("[data-play]").textContent = "Pause";
    timer = setInterval(() => { if (document.getElementById("illustrations").hidden) { stop(); return; } const next = values[c.id] + c.step * Math.max(1, Math.round((c.max - c.min) / c.step / jumps)); if (next > c.max) { stop(); return; } set(next); }, calm.matches ? 1200 : jumps > 30 ? 60 : jumps > 12 ? 300 : 1300);
  }
  function control(c) {
    if (c.options) return h("label", { className: "field" }, c.name, h("select", { name: c.id, onchange: event => { stop(); values[c.id] = event.target.value; const p = item.controls.find(x => x.id === item.play && x.id === "step"); if (p) { values.step = p.min; const s = controls.querySelector('[name="step"]'); s.value = p.min; s.dispatchEvent(new Event("input")); } paint(); } }, c.options.map(([v, t]) => h("option", { value: v, selected: v === values[c.id] }, t))));
    const read = h("strong", {}), show = () => { read.textContent = " " + values[c.id] + (c.unit ? " " + c.unit : ""); };
    const input = h("input", { type: "range", name: c.id, min: c.min, max: c.max, step: c.step, oninput: event => { values[c.id] = Number(event.target.value); show(); paint(); } }); input.value = values[c.id]; show();
    return h("label", { className: "field" }, h("span", {}, c.name, read), input);
  }
  async function related() {
    const mine = item; links.replaceChildren();
    try { topics ||= fetch("/notes/topics.json").then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(r => r.topics); const found = (await topics).filter(t => I.forTopic(t.subject, t.title).includes(mine)); if (mine !== item) return;
      links.replaceChildren(...found.map(t => button("Read: " + t.title + (t.course ? " (" + t.course + ")" : ""), () => window.GradePathNotes.open(t.slug, t.id))), ...(found.some(t => !t.course) && window.GradePathPractice ? [button("Practise this topic", () => { const t = found.find(x => !x.course); window.GradePathPractice.topic(t.subject, t.title); })] : [])); } catch { topics = null; }
  }
  function open(id, given) {
    stop(); item = I.find(id) || I.list[0]; values = I.values(item, given); picked = "";
    title.textContent = item.title; intro.textContent = item.intro;
    controls.replaceChildren(...item.controls.map(control)); if (item.play) controls.append(h("div", {}, h("button", { type: "button", className: "primary", "data-play": "", onclick: play }, "Play")));
    names.replaceChildren(...item.parts.map(p => h("button", { type: "button", "data-part": p.id, onclick: () => pick(p.id) }, p.name)));
    for (const b of picks.children) b.setAttribute("aria-pressed", String(b.dataset.id === item.id));
    paint(); pick(""); related(); GP.choose("illustrations", { item: item.id });
  }
  S.page("illustrations", (asked, first) => {
    if (first) {
      picks.replaceChildren(...I.list.map(x => h("button", { type: "button", "data-id": x.id, onclick: () => { open(x.id); title.focus({ preventScroll: true }); title.scrollIntoView({ block: "start", behavior: calm.matches ? "auto" : "smooth" }); } }, x.title, h("span", {}, x.subject))));
      host.replaceChildren(picks, h("div", { className: "st-stack" }, title, intro, controls, h("div", { className: "st-two" }, h("div", { className: "st-stack" }, stage, say), h("div", { className: "st-stack" }, about, names)), links));
    }
    open(asked?.item || GP.chosen("item") || (first ? I.list[GP.state.mode === "secondary" ? 6 : 0].id : item.id));
  });
})();
