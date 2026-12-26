/* Learning library: Nigerian History (with the language roadmap) and the Formula library.
   Renders the structured records in learn-content.js; calculations come from learn-core.js. */
(function () {
  "use strict";
  const { byId, el, onPage } = GP;
  const L = window.GradePathLearn;
  const core = window.GradePathLearnCore;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const svgNS = "http://www.w3.org/2000/svg";
  const remember = (key, value) => { try { localStorage.setItem("gradepath-learn-" + key, value); } catch { /* per-device convenience only */ } };
  const recall = key => { try { return localStorage.getItem("gradepath-learn-" + key) || ""; } catch { return ""; } };

  function svg(tag, attributes = {}) {
    const node = document.createElementNS(svgNS, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
  }
  function reviewBadge(review) {
    const badge = el("span", review.status === "reviewed" ? "Reviewed" : "Draft · awaiting review", "tag review-tag");
    badge.dataset.review = review.status;
    badge.title = review.note || "";
    return badge;
  }
  function sourceList(sources) {
    const list = el("ul", undefined, "source-list");
    for (const source of sources) {
      const item = el("li");
      const title = source.url ? GP.link(source.title, source.url) : el("cite", source.title);
      item.append(title);
      const detail = [source.author, source.publisher, source.year].filter(Boolean).join(", ");
      if (detail) item.append(el("span", " · " + detail));
      list.append(item);
    }
    return list;
  }

  /* ---------------- Nigerian History ---------------- */
  const H = L.history;
  const eraById = Object.fromEntries(H.eras.map(era => [era.id, era]));
  const regionById = Object.fromEntries(H.regions.map(region => [region.id, region]));
  const filters = { era: GP.chosen("era") || recall("era"), region: GP.chosen("region") };

  /* Shared outline of the schematic map: land, the Niger and Benue, the delta and the confluence. */
  function mapBase() {
    return [
      svg("path", { class: "map-land", d: "M38 60 C78 30 150 34 214 40 C268 30 320 22 352 48 C372 84 360 130 342 168 C326 210 300 248 282 286 C258 320 214 334 170 330 C126 332 86 312 58 286 C30 252 24 210 30 168 C34 128 22 92 38 60 Z" }),
      svg("path", { class: "map-river", d: "M30 104 C80 120 120 128 150 150 C176 170 196 186 206 206 C214 228 206 252 196 272 C188 290 176 306 168 330", pathLength: "1" }),
      svg("path", { class: "map-river benue", d: "M356 160 C318 168 286 176 260 186 C238 194 220 200 206 206", pathLength: "1" }),
      svg("path", { class: "map-delta", d: "M168 330 l-22 10 M168 330 l-4 16 M168 330 l18 12" }),
      svg("circle", { class: "map-confluence", cx: 206, cy: 206, r: 5 })
    ];
  }

  /* Small "where" map for one story: its region glows; national stories shade the whole country. */
  function whereMap(story) {
    const region = H.regions.find(item => item.id === story.region);
    const box = svg("svg", { viewBox: "0 0 390 350", class: "where-map" + (story.region === "national" ? " is-national" : ""), role: "img", "aria-label": "Map: " + (region?.label || "Nigeria") });
    box.append(...mapBase());
    if (region && story.region !== "national") {
      box.append(svg("circle", { class: "where-glow", cx: region.x, cy: region.y, r: 42 }), svg("circle", { class: "map-dot", cx: region.x, cy: region.y, r: 7 }));
      const label = svg("text", { x: region.x, y: region.y - 50, "text-anchor": "middle", class: "where-label" });
      label.textContent = region.label;
      box.append(label);
    }
    return box;
  }

  /* Boxes-and-arrows diagram from history-diagrams.js. */
  function structureDiagram(spec) {
    const figure = el("figure", undefined, "story-diagram");
    const box = svg("svg", { viewBox: "0 0 600 " + spec.h, role: "img", "aria-label": spec.title + ". " + spec.caption });
    const defs = svg("defs");
    const marker = svg("marker", { id: "arrow-" + spec.title.length + "-" + spec.h, viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto-start-reverse" });
    marker.append(svg("path", { d: "M0 0 L10 5 L0 10 z", class: "diagram-arrowhead" }));
    defs.append(marker);
    box.append(defs);
    const at = Object.fromEntries(spec.nodes.map(([id, label, x, y, w]) => [id, { label, x, y, w, h: 44 }]));
    for (const [from, to, label] of spec.edges) {
      const a = at[from], b = at[to];
      const ay = a.y + (b.y > a.y ? a.h / 2 : b.y < a.y ? -a.h / 2 : 0), by = b.y + (b.y > a.y ? -b.h / 2 : b.y < a.y ? b.h / 2 : 0);
      const ax = a.x + (b.y === a.y ? Math.sign(b.x - a.x) * a.w / 2 : 0), bx = b.x - (b.y === a.y ? Math.sign(b.x - a.x) * b.w / 2 : 0);
      box.append(svg("line", { x1: ax, y1: ay, x2: bx, y2: by, class: "diagram-edge", "marker-end": "url(#" + marker.getAttribute("id") + ")" }));
      if (label) {
        const flat = ay === by;
        const text = svg("text", { x: (ax + bx) / 2 + (flat ? 0 : 6), y: (ay + by) / 2 - (flat ? 8 : 0), "text-anchor": flat ? "middle" : "start", class: "diagram-edge-label" });
        text.textContent = label;
        box.append(text);
      }
    }
    for (const node of Object.values(at)) {
      box.append(svg("rect", { x: node.x - node.w / 2, y: node.y - node.h / 2, width: node.w, height: node.h, rx: 10, class: "diagram-node" }));
      const text = svg("text", { x: node.x, y: node.y + 5, "text-anchor": "middle", class: "diagram-label" });
      text.textContent = node.label;
      box.append(text);
    }
    figure.append(el("figcaption", spec.title, "diagram-title"), box, el("p", spec.caption, "help"));
    return figure;
  }

  function drawMap() {
    const map = byId("history-map");
    map.replaceChildren();
    map.append(svg("title"));
    map.firstChild.textContent = "Schematic map of Nigeria's regions and the Niger and Benue rivers";
    map.append(...mapBase());
    for (const region of H.regions.filter(region => region.id !== "national")) {
      const count = H.stories.filter(story => story.region === region.id).length;
      const group = svg("g", { class: "map-region", role: "button", tabindex: "0", "data-region": region.id, "aria-pressed": String(filters.region === region.id), "aria-label": region.label + ", " + count + (count === 1 ? " story" : " stories") });
      group.append(svg("circle", { class: "map-halo", cx: region.x, cy: region.y, r: 18 }), svg("circle", { class: "map-dot", cx: region.x, cy: region.y, r: 6 }));
      const text = svg("text", { x: region.x, y: region.y - 24, "text-anchor": "middle" });
      text.textContent = region.label;
      group.append(text);
      map.append(group);
    }
  }

  function selectRegion(id) {
    filters.region = filters.region === id ? "" : id;
    byId("history-region").value = filters.region;
    renderHistory();
  }

  /* Study notes: background, timeline, people, causes/consequences, key terms and essay questions. */
  function studyNotes(story) {
    const notes = story.study || window.GradePathHistoryStudy?.[story.id];
    if (!notes) return null;
    const box = el("details", undefined, "story-study");
    box.append(el("summary", "Study notes: background, timeline, key people and exam questions"));
    const visuals = el("div", undefined, "study-visuals");
    visuals.append(whereMap(story));
    if (notes.timeline?.length) {
      const line = el("ol", undefined, "study-timeline");
      line.append(...notes.timeline.map(([date, event]) => { const li = el("li"); li.append(el("strong", date), el("span", event)); return li; }));
      visuals.append(line);
    }
    box.append(visuals);
    const diagram = window.GradePathHistoryDiagrams?.[story.id];
    if (diagram) box.append(structureDiagram(diagram));
    box.append(el("h3", "Background"), ...notes.background.map(text => el("p", text)));
    const table = (rows, a, b) => {
      const list = el("dl", undefined, "study-pairs");
      for (const [left, right] of rows) list.append(el("dt", left), el("dd", right));
      return list;
    };

    if (notes.figures?.length) box.append(el("h3", "Key people"), table(notes.figures));
    const twoCol = el("div", undefined, "study-columns");
    const listOf = (title, items) => { const col = el("div"); const ul = el("ul"); ul.append(...items.map(item => el("li", item))); col.append(el("h3", title), ul); return col; };
    if (notes.causes?.length) twoCol.append(listOf("Causes and factors", notes.causes));
    if (notes.consequences?.length) twoCol.append(listOf("Consequences and significance", notes.consequences));
    box.append(twoCol);
    if (notes.terms?.length) box.append(el("h3", "Key terms"), table(notes.terms));
    if (notes.questions?.length) {
      const ol = el("ol", undefined, "study-questions");
      ol.append(...notes.questions.map(question => el("li", question)));
      box.append(el("h3", "Essay practice"), el("p", "GradePath questions written in exam style. They are not past WAEC, NECO or university papers.", "help"), ol);
    }
    return box;
  }

  const eraOrder = Object.fromEntries(H.eras.map((era, index) => [era.id, index]));
  /* Start year from a period label: "c. 900 BCE – …" → -900, "c. 9th – 10th century" → 800, "1 October 1960" → 1960. */
  function startYear(period) {
    const century = /(\d{1,2})(?:st|nd|rd|th)\b/.exec(period);
    const year = /(\d{3,4})\s*(BCE)?/.exec(period);
    if (century && (!year || century.index < year.index)) return (Number(century[1]) - 1) * 100;
    return year ? (year[2] ? -Number(year[1]) : Number(year[1])) : 0;
  }
  function renderHistory() {
    const shown = H.stories.filter(story => (!filters.era || story.era === filters.era) && (!filters.region || story.region === filters.region))
      .map((story, order) => ({ story, order })).sort((a, b) => eraOrder[a.story.era] - eraOrder[b.story.era] || startYear(a.story.period) - startYear(b.story.period) || a.order - b.order).map(entry => entry.story);
    for (const button of byId("history-eras").querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.dataset.era === filters.era));
    for (const group of byId("history-map").querySelectorAll(".map-region")) group.setAttribute("aria-pressed", String(group.dataset.region === filters.region));
    const where = filters.region ? filters.region === "national" ? " about the whole country" : " in the " + regionById[filters.region].label.toLowerCase() : "";
    const when = filters.era ? " from “" + eraById[filters.era].label + "”" : "";
    byId("history-count").textContent = shown.length + (shown.length === 1 ? " story" : " stories") + when + where + ".";
    GP.choose("history", filters);
    const draw = story => {
      const item = el("li", undefined, "story");
      item.dataset.era = story.era;
      const marker = el("div", undefined, "story-marker");
      marker.append(el("span", eraById[story.era].label, "story-era"), el("span", story.period, "story-period"));
      const body = el("article", undefined, "story-body");
      body.setAttribute("aria-labelledby", "story-" + story.id);
      const head = el("header", undefined, "story-head");
      const title = el("h2", story.title);
      title.id = "story-" + story.id;
      const meta = el("p", undefined, "story-meta");
      meta.append(el("span", regionById[story.region].label), el("span", story.people));
      head.append(title, meta);
      const evidence = el("ul", undefined, "evidence-list");
      evidence.setAttribute("aria-label", "Evidence");
      for (const item of story.evidence) {
        const row = el("li");
        const chip = el("span", H.evidenceTypes[item.type].label, "evidence-chip");
        chip.dataset.type = item.type;
        row.append(chip, el("span", item.note));
        evidence.append(row);
      }
      body.append(head, el("p", story.summary, "story-summary"), evidence);
      if (story.viewpoints.length) {
        const views = el("aside", undefined, "story-views");
        views.append(el("h3", "Different views"), ...story.viewpoints.map(view => el("p", view)));
        body.append(views);
      }
      if (story.artifact) {
        const object = el("p", undefined, "story-object");
        object.append(el("strong", story.artifact.name), el("span", " · " + story.artifact.note));
        body.append(object);
      }
      const notes = studyNotes(story);
      if (notes) body.append(notes);
      const more = el("details", undefined, "story-more");
      more.append(el("summary", "Sources, activity and review"));
      const activity = el("div", undefined, "story-activity");
      activity.append(el("h3", "Think it through"), el("p", story.activity));
      more.append(activity, el("h3", "Sources"), sourceList(story.sources));
      const review = el("p", undefined, "story-review");
      review.append(reviewBadge(story.review), el("span", " " + story.review.note));
      more.append(review);
      body.append(more);
      item.append(marker, body);
      return item;
    };
    const timeline = byId("history-timeline");
    GP.showSome(timeline, shown, draw, "No stories match these filters. Choose another era or region.", 10);
    const items = [...timeline.children];
    if (!reduceMotion.matches) items.forEach((item, index) => item.animate(
      [{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }],
      { duration: 340, delay: Math.min(index, 6) * 45, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" }));
  }

  function setupHistory() {
    const eras = byId("history-eras");
    const all = GP.clickButton("All eras", () => { filters.era = ""; remember("era", ""); renderHistory(); });
    all.dataset.era = "";
    eras.append(all, ...H.eras.map(era => {
      const button = GP.clickButton(era.label, () => { filters.era = era.id; remember("era", era.id); renderHistory(); });
      button.dataset.era = era.id;
      button.append(el("small", era.span));
      return button;
    }));
    const region = byId("history-region");
    region.append(new Option("All regions", ""), ...H.regions.map(item => new Option(item.label, item.id)));
    if (!regionById[filters.region]) filters.region = "";
    region.value = filters.region;
    region.addEventListener("change", () => { filters.region = region.value; renderHistory(); });
    if (!eraById[filters.era]) filters.era = "";
    drawMap();
    const map = byId("history-map");
    map.addEventListener("click", event => { const group = event.target.closest(".map-region"); if (group) selectRegion(group.dataset.region); });
    map.addEventListener("keydown", event => {
      const group = event.target.closest(".map-region");
      if (group && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); selectRegion(group.dataset.region); }
    });
    const key = byId("evidence-key");
    key.replaceChildren(...Object.entries(H.evidenceTypes).map(([type, info]) => {
      const item = el("div");
      const chip = el("span", info.label, "evidence-chip");
      chip.dataset.type = type;
      item.append(chip, el("span", info.detail));
      return item;
    }));
    renderHistory();
    renderLanguages();
  }

  function renderLanguages() {
    const open = L.languages.registry.filter(language => language.status === "open");
    const drafts = L.languages.registry.filter(language => language.status === "draft");
    byId("language-summary").textContent = (open.length
      ? open.length + " language course" + (open.length === 1 ? " is" : "s are") + " open. "
      : "No course is fully reviewed yet. ")
      + (drafts.length ? "Draft starter lessons are available for " + drafts.map(language => language.name).join(", ") + ", awaiting native-speaker review." : "");
    byId("language-requirements").replaceChildren(...L.languages.requirements.map(text => el("li", text)));
    const status = { open: "Open", draft: "Draft lessons", "in-preparation": "In preparation", planned: "Planned" };
    const lessons = window.GradePathLanguages;
    byId("language-registry").replaceChildren(...L.languages.registry.map(language => {
      const item = el("li", undefined, "language-item");
      const name = el("strong", language.name);
      name.lang = language.code;
      const tag = el("span", status[language.status] + " · phase " + language.phase, "tag");
      tag.dataset.status = language.status;
      item.append(name, tag, el("span", language.script, "secondary"));
      const course = lessons?.courses[language.code];
      if (course && ["draft", "open"].includes(language.status)) item.append(courseView(language, course, lessons.review));
      return item;
    }));
  }

  /* One course: units as tables. "Hide meanings" turns each unit into self-test flashcards (tap to reveal). */
  function courseView(language, course, review) {
    const box = el("details", undefined, "lang-course");
    box.append(el("summary", "Starter lessons in " + language.name));
    const badge = el("p", undefined, "story-review");
    badge.append(reviewBadge(review), el("span", " " + review.note));
    box.append(el("p", course.intro), badge);
    const quiz = el("button", "Hide meanings to test yourself");
    quiz.type = "button";
    quiz.addEventListener("click", () => {
      const hiding = box.classList.toggle("lang-hide");
      quiz.textContent = hiding ? "Show all meanings" : "Hide meanings to test yourself";
    });
    box.append(quiz);
    for (const unit of course.units) {
      const section = el("div", undefined, "lang-unit");
      const table = el("table", undefined, "lang-table");
      const head = el("tr");
      head.append(el("th", language.name), el("th", "English"));
      const thead = el("thead"); thead.append(head);
      const tbody = el("tbody");
      for (const [term, meaning, note] of unit.items) {
        const row = el("tr");
        const word = el("td", term);
        word.lang = language.code;
        const cell = el("td");
        const value = el("span", meaning, "lang-meaning");
        value.tabIndex = 0;
        value.addEventListener("click", () => value.classList.toggle("shown"));
        cell.append(value);
        if (note) cell.append(el("div", note, "lang-note"));
        row.append(word, cell);
        tbody.append(row);
      }
      table.append(thead, tbody);
      section.append(el("h4", unit.title), table);
      box.append(section);
    }
    return box;
  }

  /* ---------------- Formula library ---------------- */
  const E = L.engineering;
  const formula = { level: recall("level") || "all", discipline: "", topic: recall("topic") };
  function visibleTopics() {
    return E.topics.filter(topic => (formula.level === "all" || topic.level === formula.level) && (!formula.discipline || topic.discipline === formula.discipline));
  }

  function renderFormulaIndex() {
    for (const button of byId("formula-levels").querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.dataset.level === formula.level));
    const disciplines = [...new Set(E.topics.filter(topic => formula.level === "all" || topic.level === formula.level).map(topic => topic.discipline))];
    GP.replaceOptions(byId("formula-discipline"), disciplines.map(name => [name, name]), "All disciplines");
    formula.discipline = byId("formula-discipline").value;
    const topics = visibleTopics();
    if (!topics.some(topic => topic.id === formula.topic)) formula.topic = topics[0]?.id || "";
    /* Listed under their topic: physics, chemistry, mathematics, the business subjects, then university ones. */
    const order = ["Mechanics", "Machines", "Energy", "Properties of matter", "Heat", "Gas laws", "Waves", "Light", "Electricity", "Modern physics", "Chemistry", "Electrochemistry", "Algebra", "Sequences", "Coordinate geometry", "Mensuration", "Commercial arithmetic", "Economics", "Accounts"];
    const rank = name => { const at = order.indexOf(name); return at < 0 ? order.length : at; };
    const groups = [...new Set(topics.map(topic => topic.discipline))].sort((a, b) => rank(a) - rank(b));
    byId("formula-list").replaceChildren(...groups.flatMap(name => [el("li", name, "formula-group"), ...topics.filter(topic => topic.discipline === name).map(topic => {
      const item = el("li");
      const button = GP.clickButton("", () => { formula.topic = topic.id; remember("topic", topic.id); renderFormulaIndex(); if (matchMedia("(max-width: 899px)").matches) byId("formula-detail").scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" }); });
      button.className = "formula-pick";
      button.setAttribute("aria-current", String(topic.id === formula.topic));
      button.append(el("span", topic.display, "formula-pick-eq"), el("span", topic.title, "formula-pick-title"), el("span", E.levels[topic.level], "formula-pick-meta"));
      item.append(button);
      return item;
    })]));
    renderFormulaDetail();
  }

  function stepsList(steps) {
    const list = el("ol", undefined, "steps");
    list.append(...steps.map(step => el("li", step)));
    return list;
  }

  function renderFormulaDetail() {
    const detail = byId("formula-detail");
    const topic = E.topics.find(item => item.id === formula.topic);
    if (!topic) { detail.replaceChildren(el("p", "No formulas match this level and discipline yet.", "empty")); return; }
    const head = el("header", undefined, "formula-head");
    const tags = el("div", undefined, "formula-tags");
    const level = el("span", E.levels[topic.level], "tag");
    level.dataset.tone = "accent";
    tags.append(level, el("span", topic.discipline, "tag"), reviewBadge(topic.review));
    const title = el("h2", topic.title);
    title.id = "formula-title";
    head.append(tags, el("p", topic.principle, "eyebrow"), title);
    const display = el("p", topic.display, "formula-display");
    display.setAttribute("aria-label", "Formula: " + topic.display);

    const symbols = el("table", undefined, "symbol-table");
    const caption = el("caption", "What each symbol means");
    const thead = el("thead");
    const header = el("tr");
    header.append(el("th", "Symbol"), el("th", "Quantity"), el("th", "SI unit"));
    thead.append(header);
    const tbody = el("tbody");
    for (const symbol of topic.symbols) {
      const tr = el("tr");
      const unit = el("td");
      unit.append(el("strong", symbol.unit), el("span", " " + symbol.unitName, "secondary"));
      tr.append(el("td", symbol.symbol, "symbol-cell"), el("td", symbol.name), unit);
      tbody.append(tr);
    }
    symbols.append(caption, thead, tbody);

    const assumptions = el("section", undefined, "formula-block");
    assumptions.append(el("h3", "Assumptions"), Object.assign(el("ul"), { className: "plain-list" }));
    assumptions.lastChild.append(...topic.assumptions.map(text => el("li", text)));

    const blocks = [head, display, el("p", topic.explanation, "formula-lead"), symbols, assumptions];
    if (topic.derivation) {
      const derive = el("details", undefined, "formula-block derivation");
      derive.open = topic.level === "university";
      derive.append(el("summary", "Derivation (university level)"), stepsList(topic.derivation));
      blocks.push(derive);
    }

    const worked = core.solve(topic.id, topic.example.target, topic.example.given);
    const example = el("section", undefined, "formula-block worked");
    example.append(el("h3", "Worked example"), el("p", topic.example.prompt));
    if (!worked.error) example.append(stepsList(worked.steps));
    blocks.push(example);

    const calc = el("form", undefined, "formula-block calc");
    calc.noValidate = true;
    calc.setAttribute("aria-labelledby", "calc-title");
    const calcTitle = el("h3", "Try your own numbers");
    calcTitle.id = "calc-title";
    const target = el("select");
    target.id = "calc-target";
    target.append(...topic.solveFor.map(symbol => new Option(symbol + " · " + topic.symbols.find(item => item.symbol === symbol).name, symbol)));
    target.value = topic.example.target;
    const targetLabel = el("label", "Solve for", "field");
    targetLabel.append(target);
    const inputs = el("div", undefined, "fields two calc-inputs");
    const output = el("output", undefined, "calc-output");
    output.setAttribute("aria-live", "polite");
    output.htmlFor = "calc-target";
    function drawInputs() {
      const symbols = core.inputsFor(topic.id, target.value, topic.solveFor);
      inputs.replaceChildren(...symbols.map(symbol => {
        const info = topic.symbols.find(item => item.symbol === symbol);
        const label = el("label", info.symbol + " · " + info.name + " (" + info.unit + ")", "field");
        const input = el("input");
        input.type = "number"; input.step = "any"; input.inputMode = "decimal"; input.required = true;
        input.dataset.symbol = symbol;
        if (topic.example.given[symbol] !== undefined) input.value = topic.example.given[symbol];
        label.append(input);
        return label;
      }));
      output.replaceChildren();
    }
    target.addEventListener("change", drawInputs);
    calc.addEventListener("submit", event => {
      event.preventDefault();
      const values = {};
      for (const input of inputs.querySelectorAll("input")) values[input.dataset.symbol] = input.value === "" ? Number.NaN : input.valueAsNumber;
      const result = core.solve(topic.id, target.value, values);
      if (result.error) {
        output.dataset.tone = "error";
        output.replaceChildren(el("p", result.error));
        inputs.querySelector("input:invalid, input:placeholder-shown")?.focus();
        return;
      }
      output.dataset.tone = "success";
      const answer = el("p", undefined, "calc-answer");
      answer.append(el("span", target.value + " = "), el("strong", core.format(result.value)), el("span", " " + result.unit));
      output.replaceChildren(answer, stepsList(result.steps));
    });
    const submit = el("button", "Calculate", "primary");
    submit.type = "submit";
    calc.append(calcTitle, el("p", "Enter values in SI units. GradePath calculates this with tested code, not AI.", "help"), targetLabel, inputs, submit, output);
    drawInputs();
    blocks.push(calc);

    const practice = el("section", undefined, "formula-block practice");
    const reveal = el("details");
    reveal.append(el("summary", "Show the answer"), el("p", undefined, "practice-answer"), el("p", topic.practice.explanation));
    reveal.querySelector(".practice-answer").append(el("strong", topic.practice.answer));
    practice.append(el("h3", "Practice"), el("p", topic.practice.question), reveal);
    blocks.push(practice);

    const source = el("section", undefined, "formula-block formula-sources");
    source.append(el("h3", "Sources"), sourceList(topic.sources), el("p", topic.review.note, "help"));
    blocks.push(source);

    detail.setAttribute("aria-labelledby", "formula-title");
    detail.replaceChildren(...blocks);
    if (!reduceMotion.matches) detail.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.22,1,.36,1)" });
  }

  function setupFormulas() {
    const levels = byId("formula-levels");
    levels.append(...[["all", "All levels"], ["secondary", "Secondary"], ["university", "University"]].map(([id, label]) => {
      const button = GP.clickButton(label, () => { formula.level = id; remember("level", id); renderFormulaIndex(); });
      button.dataset.level = id;
      return button;
    }));
    byId("formula-discipline").addEventListener("change", () => { formula.discipline = byId("formula-discipline").value; renderFormulaIndex(); });
    if (!["all", "secondary", "university"].includes(formula.level)) formula.level = "all";
    renderFormulaIndex();
  }

  let historyReady = false, formulasReady = false;
  onPage(current => {
    if (current === "history" && !historyReady) { historyReady = true; setupHistory(); }
    if (current === "formulas" && !formulasReady) {
      formulasReady = true;
      /* Default the level to the learner's study path on first visit. */
      if (!recall("level")) formula.level = GP.state.mode === "secondary" ? "secondary" : "all";
      setupFormulas();
    }
  });
})();
