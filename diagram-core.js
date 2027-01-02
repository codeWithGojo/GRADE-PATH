/* Turns a short outline into a laid-out, labelled diagram. No AI and no network; the AI tutor, when it is on, only writes the outline.
   Outline, one idea per line:
     Title                      the first line of a mind map, or "# Title" anywhere
       Branch: what it means    indent for a part of the line above; after a colon comes the explanation
     A -> B: label              an arrow, with words on it if you like
     Is it raining?             a line ending in ? is a decision in a flowchart */
(function (root) {
  "use strict";
  const TYPES = { flow: "Flowchart", mind: "Mind map", concept: "Concept map", cycle: "Cycle", process: "Process", layers: "System or network" };
  const LIMIT = { nodes: 40, edges: 70, label: 60, about: 400 };
  const cut = (text, n) => { const t = String(text || "").trim().replace(/\s+/g, " "); return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t; };

  function parse(source, type = "flow") {
    if (!TYPES[type]) throw new Error("Choose a kind of diagram.");
    const nodes = [], edges = [], byKey = new Map(), stack = []; let title = "";
    const node = (label, about = "") => {
      const text = cut(label.replace(/^["'\[({]+|["'\])}]+$/g, ""), LIMIT.label), key = text.toLowerCase();
      if (!text) throw new Error("A line has an arrow but no name on one side.");
      if (!byKey.has(key)) { if (nodes.length >= LIMIT.nodes) throw new Error("Use up to " + LIMIT.nodes + " boxes. Split a bigger topic into two diagrams."); const n = { id: "n" + (nodes.length + 1), label: text, about: "", kind: /\?$/.test(text) ? "decision" : /^(start|stop|end|begin|finish)\b/i.test(text) ? "end" : "step" }; byKey.set(key, n); nodes.push(n); }
      const n = byKey.get(key); if (about && !n.about) n.about = cut(about, LIMIT.about); return n;
    };
    const edge = (a, b, label = "") => { if (a === b) throw new Error("“" + a.label + "” points to itself."); if (!edges.some(e => e.from === a.id && e.to === b.id)) { if (edges.length >= LIMIT.edges) throw new Error("Use up to " + LIMIT.edges + " arrows."); edges.push({ from: a.id, to: b.id, label: cut(label, 32) }); } };
    for (const raw of String(source || "").replace(/\t/g, "  ").split(/\r?\n/).slice(0, 200)) {
      if (!raw.trim()) continue;
      if (/^\s*#/.test(raw)) { title ||= cut(raw.replace(/^\s*#+/, ""), 80); continue; }
      const line = raw.trim().replace(/^[-*•]\s+/, ""), indent = raw.search(/\S/), parts = line.split(/\s*(?:->|→|=>)\s*/);
      if (parts.length > 1) {
        const last = parts.at(-1), colon = last.indexOf(":"), label = colon > 0 ? last.slice(colon + 1) : ""; if (colon > 0) parts[parts.length - 1] = last.slice(0, colon);
        for (let i = 1; i < parts.length; i++) edge(node(parts[i - 1]), node(parts[i]), i === parts.length - 1 ? label : "");
        stack.length = 0; continue;
      }
      const colon = line.search(/:\s/), n = node(colon > 0 ? line.slice(0, colon) : line, colon > 0 ? line.slice(colon + 1) : "");
      while (stack.length && stack.at(-1).indent >= indent) stack.pop();
      if (stack.length && stack.at(-1).n !== n) edge(stack.at(-1).n, n);
      stack.push({ indent, n });
    }
    if (nodes.length < 2) throw new Error("Write at least two lines, or an arrow such as Evaporation -> Condensation.");
    /* A plain list of steps with no arrows or indents joins up in order. */
    if (!edges.length) { if (type === "mind" || type === "concept" || type === "layers") for (const n of nodes.slice(1)) edge(nodes[0], n); else { nodes.slice(1).forEach((n, i) => edge(nodes[i], n)); if (type === "cycle") edge(nodes.at(-1), nodes[0]); } }
    return { type, title: title || nodes[0].label, nodes, edges };
  }

  /* Words wrapped to lines; a box is as big as its words need. */
  function wrap(text, width = 20) { const lines = [""]; for (const word of text.split(" ")) { if (lines.at(-1) && (lines.at(-1) + " " + word).length > width) lines.push(""); lines[lines.length - 1] += (lines.at(-1) ? " " : "") + word; } return lines.map(l => cut(l, 26)); }
  const size = n => { const lines = wrap(n.label, n.kind === "decision" ? 16 : 20), long = Math.max(...lines.map(l => l.length)); return { lines, w: Math.max(96, long * 8.4 + (n.kind === "decision" ? 72 : 32)), h: lines.length * 20 + (n.kind === "decision" ? 48 : 24) }; };

  function layers(graph) {
    const depth = new Map(), into = new Map(graph.nodes.map(n => [n.id, 0])), out = new Map(graph.nodes.map(n => [n.id, []])), back = new Set();
    for (const e of graph.edges) out.get(e.from).push(e);
    /* Arrows that go round again are left out while levels are found. */
    const seen = new Map(), visit = id => { seen.set(id, 1); for (const e of out.get(id)) { if (seen.get(e.to) === 1) back.add(e); else if (!seen.has(e.to)) visit(e.to); } seen.set(id, 2); };
    for (const n of graph.nodes) if (!seen.has(n.id)) visit(n.id);
    for (const e of graph.edges) if (!back.has(e)) into.set(e.to, into.get(e.to) + 1);
    const queue = graph.nodes.filter(n => !into.get(n.id)).map(n => n.id); for (const id of queue) depth.set(id, 0);
    for (let i = 0; i < queue.length; i++) for (const e of out.get(queue[i])) { if (back.has(e)) continue; depth.set(e.to, Math.max(depth.get(e.to) || 0, depth.get(queue[i]) + 1)); into.set(e.to, into.get(e.to) - 1); if (!into.get(e.to)) queue.push(e.to); }
    const rows = []; for (const n of graph.nodes) (rows[depth.get(n.id)] ||= []).push(n.id);
    return { rows, back, depth };
  }

  function layout(graph) {
    const box = new Map(graph.nodes.map(n => [n.id, { ...n, ...size(n) }])), paths = [], GAP = 36;
    if (graph.type === "mind") {
      /* A tree both ways from the middle. Extra arrows become curved links. */
      const kids = new Map(graph.nodes.map(n => [n.id, []])), parent = new Map(), first = graph.nodes[0].id, queue = [first]; parent.set(first, null);
      for (let i = 0; i < queue.length; i++) for (const e of graph.edges) if (e.from === queue[i] && !parent.has(e.to)) { parent.set(e.to, e.from); kids.get(e.from).push(e.to); queue.push(e.to); }
      for (const n of graph.nodes) if (!parent.has(n.id)) { parent.set(n.id, first); kids.get(first).push(n.id); }
      const tall = id => { const list = kids.get(id); return Math.max(box.get(id).h + 14, list.reduce((s, k) => s + tall(k), 0)); };
      const place = (id, x, y, side) => { const b = box.get(id); b.x = side > 0 ? x : x - b.w; b.y = y - b.h / 2; const list = kids.get(id); let at = y - list.reduce((s, k) => s + tall(k), 0) / 2; for (const k of list) { const t = tall(k); place(k, side > 0 ? b.x + b.w + 56 : b.x - 56, at + t / 2, side); at += t; } };
      const top = kids.get(first), half = top.reduce((s, k) => s + tall(k), 0) / 2, right = [], left = []; let used = 0; for (const k of top) { if (used < half || !right.length) right.push(k); else left.push(k); used += tall(k); }
      const c = box.get(first); c.kind = "main"; c.x = -c.w / 2; c.y = -c.h / 2;
      for (const [list, side] of [[right, 1], [left, -1]]) { let at = -list.reduce((s, k) => s + tall(k), 0) / 2; for (const k of list) { const t = tall(k); place(k, side * (c.w / 2 + 64), at + t / 2, side); at += t; } }
      for (const e of graph.edges) { const a = box.get(e.from), b = box.get(e.to), side = b.x + b.w / 2 >= a.x + a.w / 2 ? 1 : -1, x1 = side > 0 ? a.x + a.w : a.x, x2 = side > 0 ? b.x : b.x + b.w, y1 = a.y + a.h / 2, y2 = b.y + b.h / 2, m = (x1 + x2) / 2; paths.push({ ...e, plain: parent.get(e.to) === e.from && !e.label, d: `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`, lx: m, ly: (y1 + y2) / 2 }); }
    } else if (graph.type === "cycle") {
      const n = graph.nodes.length, wide = Math.max(...[...box.values()].map(b => b.w)), words = Math.max(0, ...graph.edges.map(e => e.label.length * 7.2)), R = Math.max(130, n * (wide + 34 + words * .8) / (2 * Math.PI)), ring = R * .78;
      graph.nodes.forEach((node, i) => { const b = box.get(node.id), a = -Math.PI / 2 + i * 2 * Math.PI / n; b.x = R * Math.cos(a) - b.w / 2; b.y = ring * Math.sin(a) - b.h / 2; });
      for (const e of graph.edges) { const a = box.get(e.from), b = box.get(e.to), ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2, two = graph.edges.some(o => o.from === e.to && o.to === e.from), long = Math.hypot(bx - ax, by - ay) || 1, off = two ? 46 : 0, mx = (ax + bx) / 2 * (two ? 1.05 : 1.18) + off * (by - ay) / long, my = (ay + by) / 2 * (two ? 1.05 : 1.18) - off * (bx - ax) / long, [x1, y1] = edgeOf(a, mx, my), [x2, y2] = edgeOf(b, mx, my); paths.push({ ...e, d: `M${x1} ${y1}Q${mx} ${my} ${x2} ${y2}`, lx: (x1 + 2 * mx + x2) / 4, ly: (y1 + 2 * my + y2) / 4 }); }
    } else {
      const { rows, back, depth } = layers(graph), across = graph.type === "process" && graph.nodes.length <= 5 && rows.every(r => r.length === 1), near = (id, row) => { const list = graph.edges.flatMap(e => e.to === id && row.includes(e.from) ? [row.indexOf(e.from)] : e.from === id && row.includes(e.to) ? [row.indexOf(e.to)] : []); return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null; };
      for (let pass = 0; pass < 6; pass++) for (let i = 1; i < rows.length; i++) { const j = pass % 2 ? rows.length - 1 - i : i, other = rows[pass % 2 ? j + 1 : j - 1]; if (other) { const at = new Map(rows[j].map((id, k) => [id, near(id, other) ?? k])); rows[j].sort((a, b) => at.get(a) - at.get(b)); } }
      let along = 0;
      for (const row of rows) {
        const big = Math.max(...row.map(id => box.get(id)[across ? "w" : "h"]));
        let at = -(row.reduce((s, id) => s + box.get(id)[across ? "h" : "w"], 0) + GAP * (row.length - 1)) / 2;
        for (const id of row) { const b = box.get(id); if (across) { b.x = along; b.y = at; at += b.h + GAP; } else { b.x = at; b.y = along + (big - b.h) / 2; at += b.w + GAP; } }
        along += big + (across ? Math.max(58, 40 + 7.2 * Math.max(0, ...graph.edges.filter(e => row.includes(e.from)).map(e => e.label.length))) : 58);
      }
      const all = [...box.values()], right = Math.max(...all.map(b => b.x + b.w)), left = Math.min(...all.map(b => b.x)), low = Math.max(...all.map(b => b.y + b.h)); let lane = 0; const used = { 1: 0, [-1]: 0 };
      const starts = new Map(), ends = new Map(), share = (map, id, count) => { const i = map.get(id) || 0; map.set(id, i + 1); return count > 1 ? (i + 1) / (count + 1) : .5; };
      const last = (id, side) => { const row = rows[depth.get(id)]; return side > 0 ? row.at(-1) === id : row[0] === id; };
      for (const e of [...graph.edges].sort((p, q) => box.get(p.to).x - box.get(q.to).x)) {
        const a = box.get(e.from), b = box.get(e.to), far = back.has(e) || depth.get(e.to) - depth.get(e.from) > 1;
        /* An arrow that jumps rows goes round the outside, on the side where nothing stands in its way. If both sides are blocked it leaves below its box and arrives from above. */
        if (far && across) { lane += 1; const L = low + 22 * lane, x1 = a.x + a.w / 2, x2 = b.x + b.w / 2; paths.push({ ...e, d: `M${x1} ${a.y + a.h}V${L}H${x2}V${b.y + b.h}`, lx: (x1 + x2) / 2, ly: L }); continue; }
        if (far) {
          const side = last(e.from, 1) && last(e.to, 1) ? 1 : last(e.from, -1) && last(e.to, -1) ? -1 : last(e.from, -1) && !last(e.from, 1) ? -1 : 1, words = e.label.length * 7.2 + 12, L = (side > 0 ? right : left) + side * (used[side] + 16 + words / 2), r = 12;
          used[side] += Math.max(22, words + 8);
          const y0 = a.y + a.h / 2, y1 = last(e.from, side) ? y0 : a.y + a.h + 14, y3 = b.y + b.h / 2, y2 = last(e.to, side) ? y3 : b.y - 14, s = y2 > y1 ? 1 : -1, out = last(e.from, side) ? `M${side > 0 ? a.x + a.w : a.x} ${y1}` : `M${a.x + a.w / 2} ${a.y + a.h}V${y1}`, into = last(e.to, side) ? `H${side > 0 ? b.x + b.w : b.x}` : `H${b.x + b.w * .8}V${b.y}`;
          paths.push({ ...e, d: `${out}H${L - side * r}Q${L} ${y1} ${L} ${y1 + s * r}V${y2 - s * r}Q${L} ${y2} ${L - side * r} ${y2}${into}`, lx: L, ly: (y1 + y2) / 2 }); continue;
        }
        if (across) { const x1 = a.x + a.w, x2 = b.x, y = a.y + a.h / 2; paths.push({ ...e, d: `M${x1} ${y}L${x2} ${b.y + b.h / 2}`, lx: (x1 + x2) / 2, ly: y - 12 }); continue; }
        const outs = graph.edges.filter(x => x.from === e.from && !back.has(x)).length, ins = graph.edges.filter(x => x.to === e.to && !back.has(x)).length, x1 = a.kind === "decision" ? a.x + a.w / 2 : a.x + a.w * share(starts, e.from, outs), x2 = b.kind === "decision" ? b.x + b.w / 2 : b.x + b.w * share(ends, e.to, ins), y1 = a.y + a.h, y2 = b.y, m = (y1 + y2) / 2;
        paths.push({ ...e, d: `M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}`, lx: (x1 + x2) / 2, ly: m });
      }
    }
    const boxes = [...box.values()], labels = paths.filter(p => p.label).map(p => ({ x: p.lx - p.label.length * 3.6 - 6, w: p.label.length * 7.2 + 12, y: p.ly - 11, h: 22 })), all = [...boxes, ...labels, ...paths.map(p => ({ x: p.lx, w: 0, y: p.ly, h: 0 }))], x = Math.min(...all.map(b => b.x)) - 24, y = Math.min(...all.map(b => b.y)) - 24;
    return { boxes, paths, view: { x, y, w: Math.max(...all.map(b => b.x + b.w)) + 24 - x, h: Math.max(...all.map(b => b.y + b.h)) + 24 - y } };
  }
  function edgeOf(b, tx, ty) { const cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = tx - cx, dy = ty - cy, k = Math.min(b.w / 2 / Math.abs(dx || 1e-9), b.h / 2 / Math.abs(dy || 1e-9)); return [cx + dx * k, cy + dy * k]; }

  /* The order boxes are explained in: along the arrows, from the start. */
  function order(graph) { const out = [], seen = new Set(), into = new Set(graph.edges.map(e => e.to)), queue = [...graph.nodes.filter(n => !into.has(n.id)), ...graph.nodes].map(n => n.id); while (queue.length) { const id = queue.shift(); if (seen.has(id)) continue; seen.add(id); out.push(id); queue.unshift(...graph.edges.filter(e => e.from === id && !seen.has(e.to)).map(e => e.to)); } return out; }

  /* Fewer boxes: the finest details go first. A box in the middle of a chain stays, so the story still joins up. */
  function simplify(graph) {
    if (graph.nodes.length <= 4) return graph;
    const degree = id => graph.edges.filter(e => e.from === id || e.to === id).length, first = graph.nodes[0].id, { depth } = layers(graph), leaves = graph.nodes.filter(n => n.id !== first && n.kind !== "end" && degree(n.id) === 1 && graph.edges.some(e => e.to === n.id)), deep = Math.max(...leaves.map(n => depth.get(n.id) || 0), 0), drop = new Set(leaves.filter(n => depth.get(n.id) === deep && deep > 1).slice(0, graph.nodes.length - 4).map(n => n.id));
    if (!drop.size) return graph;
    const kept = graph.nodes.filter(n => !drop.has(n.id)).map(n => { const gone = graph.edges.filter(e => e.from === n.id && drop.has(e.to)).map(e => graph.nodes.find(x => x.id === e.to).label); return gone.length ? { ...n, about: cut((n.about ? n.about + " " : "") + "Includes: " + gone.join(", ") + ".", LIMIT.about) } : n; });
    return { ...graph, nodes: kept, edges: graph.edges.filter(e => !drop.has(e.from) && !drop.has(e.to)) };
  }

  const esc = text => String(text).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  /* colours: { ink, muted, line, fill, soft, accent }. The same drawing is used on the page and in a saved file. */
  function svg(graph, colours, { id = "d", plain = false } = {}) {
    const { boxes, paths, view } = layout(graph), c = colours, f = n => Math.round(n * 10) / 10, shape = b => {
      const fill = b.kind === "main" ? c.accent : b.kind === "decision" ? c.soft : c.fill, line = `fill="${fill}" stroke="${b.kind === "step" ? c.line : c.accent}" stroke-width="1.5"`;
      return b.kind === "decision" ? `<path d="M${f(b.x + b.w / 2)} ${f(b.y)}L${f(b.x + b.w)} ${f(b.y + b.h / 2)}L${f(b.x + b.w / 2)} ${f(b.y + b.h)}L${f(b.x)} ${f(b.y + b.h / 2)}Z" ${line}/>` : `<rect x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" rx="${b.kind === "end" || b.kind === "main" ? f(b.h / 2) : 8}" ${line}/>`;
    };
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[view.x, view.y, view.w, view.h].map(f).join(" ")}" ${plain ? `width="${f(view.w * 2)}" height="${f(view.h * 2)}"` : ""} role="group" aria-label="${esc(TYPES[graph.type] + ": " + graph.title)}" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="14"><defs><marker id="${id}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${c.muted}"/></marker></defs>${plain ? `<rect x="${f(view.x)}" y="${f(view.y)}" width="${f(view.w)}" height="${f(view.h)}" fill="${c.fill}"/>` : ""}`
      + paths.map(p => `<g data-from="${p.from}" data-to="${p.to}"><path d="${p.d.replace(/-?\d+\.\d+/g, n => f(Number(n)))}" fill="none" stroke="${c.muted}" stroke-width="1.5"${p.plain ? "" : ` marker-end="url(#${id}-arrow)"`}/></g>`).join("")
      + paths.filter(p => p.label).map(p => `<g data-from="${p.from}" data-to="${p.to}"><rect x="${f(p.lx - p.label.length * 3.6 - 5)}" y="${f(p.ly - 10)}" width="${f(p.label.length * 7.2 + 10)}" height="20" rx="4" fill="${c.fill}"/><text x="${f(p.lx)}" y="${f(p.ly + 4)}" text-anchor="middle" font-size="12" fill="${c.ink}">${esc(p.label)}</text></g>`).join("")
      + boxes.map(b => `<g data-node="${b.id}"${plain ? "" : ` tabindex="0" role="button" aria-pressed="false" aria-label="${esc(b.label + (b.about ? ": " + b.about : ""))}"`}>${shape(b)}<text text-anchor="middle" font-weight="${b.kind === "main" ? 700 : 600}" fill="${b.kind === "main" ? c.onAccent : c.ink}">${b.lines.map((line, i) => `<tspan x="${f(b.x + b.w / 2)}" y="${f(b.y + b.h / 2 + 5 + (i - (b.lines.length - 1) / 2) * 20)}">${esc(line)}</tspan>`).join("")}</text></g>`).join("") + "</svg>";
  }

  /* A mind map of a study note: only what the note says. */
  function fromNote(topic) {
    const safe = t => cut(String(t).replace(/\s*(->|→|=>)\s*/g, " to ").replace(/:\s/g, ", ").replace(/^#+\s*/, ""), LIMIT.label), lines = [safe(topic.title) + ": " + (topic.summary || "")], group = (name, list) => { if (list.length) lines.push("  " + name, ...list); }, used = new Set([safe(topic.title).toLowerCase()]), item = (label, about) => { const l = safe(label); if (!l || used.has(l.toLowerCase())) return []; used.add(l.toLowerCase()); return ["    " + l + (about ? ": " + String(about).replace(/\n/g, " ") : "")]; };
    group("Key terms", (topic.definitions || []).slice(0, 6).flatMap(([t, m]) => item(t, m)));
    group("Explained", (topic.details || []).slice(0, 5).flatMap(([t, m]) => item(t, m)));
    group("Formulas", (topic.formulas || []).slice(0, 5).flatMap(([t, m]) => item(t, m)));
    group("Dates", (topic.dates || []).slice(0, 5).flatMap(([t, m]) => item(t, m)));
    group("Remember", (topic.points || []).slice(0, 5).flatMap(p => item(p.split(/[.;:,]\s/)[0], p)));
    group("Avoid", (topic.mistakes || []).slice(0, 3).flatMap(p => item(p.split(/[.;:,]\s/)[0], p)));
    return lines.join("\n");
  }

  const TEMPLATES = [
    { name: "Photosynthesis", course: "Biology", type: "process", text: "# Photosynthesis\nLight reaction: Chlorophyll in the thylakoids absorbs light. Water is split, oxygen is released, and ATP and NADPH are made.\nCalvin cycle: In the stroma, ATP and NADPH from the light reaction turn carbon dioxide into sugar.\nGlucose: Used for respiration, or stored as starch.\nLight reaction -> Calvin cycle: ATP, NADPH\nCalvin cycle -> Glucose: CO₂ fixed" },
    { name: "Nitrogen cycle", course: "Biology", type: "cycle", text: "# Nitrogen cycle\nNitrogen in air: About 78% of the air. Most living things can't use it directly.\nNitrates in soil: The form most plants take in through their roots.\nPlant protein: Plants build amino acids and proteins from nitrates.\nAnimal protein: Animals get nitrogen by eating plants or other animals.\nAmmonia: Decomposers release it from dead matter and waste.\nNitrogen in air -> Nitrates in soil: fixation\nNitrates in soil -> Plant protein: absorption\nPlant protein -> Animal protein: feeding\nAnimal protein -> Ammonia: decay\nAmmonia -> Nitrates in soil: nitrification\nNitrates in soil -> Nitrogen in air: denitrification" },
    { name: "Classification of matter", course: "Chemistry", type: "mind", text: "Matter: Anything that has mass and takes up space.\n  Pure substances: Fixed composition and fixed melting point.\n    Elements: One kind of atom, such as iron or oxygen.\n    Compounds: Two or more elements chemically joined in a fixed ratio, such as water.\n  Mixtures: Substances together but not chemically joined.\n    Homogeneous: The same all through, such as salt solution or air.\n    Heterogeneous: Parts can be told apart, such as sand and water." },
    { name: "Nature of the roots of a quadratic", course: "Mathematics", type: "flow", text: "# Nature of the roots\nStart -> Find D = b² − 4ac\nFind D = b² − 4ac: Use a, b and c from ax² + bx + c = 0, with their signs.\nFind D = b² − 4ac -> Is D negative?\nIs D negative? -> No real roots: yes\nIs D negative? -> Is D zero?: no\nIs D zero? -> Two equal real roots: yes\nIs D zero? -> Two different real roots: no\nNo real roots: The curve doesn't meet the x-axis.\nTwo equal real roots: The curve touches the x-axis once.\nTwo different real roots: The curve crosses the x-axis twice." },
    { name: "Finding the largest number", course: "COS 102", type: "flow", text: "# Largest number in a list\nStart -> Set largest = first number\nSet largest = first number -> Any numbers left?\nAny numbers left? -> Read the next number: yes\nRead the next number -> Is it bigger than largest?\nIs it bigger than largest? -> Set largest = this number: yes\nIs it bigger than largest? -> Any numbers left?: no\nSet largest = this number -> Any numbers left?\nAny numbers left? -> Print largest: no\nPrint largest -> End\nSet largest = first number: Not 0. A list of negative numbers would give a wrong answer.\nAny numbers left?: This decides whether the loop goes round again or stops.\nRead the next number: Take the next one in the list.\nIs it bigger than largest?: Compare it with the largest so far.\nSet largest = this number: Remember the new largest and go on.\nPrint largest: After every number has been compared, this is the answer." },
    { name: "Fetch–decode–execute cycle", course: "IFT 212", type: "cycle", text: "# Fetch–decode–execute cycle\nFetch: The instruction at the address in the program counter is copied into the instruction register.\nMove the counter on: The program counter now holds the next address.\nDecode: The control unit works out what the instruction means.\nExecute: The ALU or another part carries it out.\nStore: The result goes to a register or to memory.\nFetch -> Move the counter on\nMove the counter on -> Decode\nDecode -> Execute\nExecute -> Store\nStore -> Fetch" },
    { name: "States of a process", course: "CSC 308", type: "concept", text: "# Process states\nNew: The process is being created.\nReady: It could run, but is waiting for the CPU.\nRunning: Its instructions are being carried out.\nWaiting: It can't go on until something happens, such as a disk read ending.\nTerminated: It has finished.\nNew -> Ready: admitted\nReady -> Running: chosen\nRunning -> Waiting: asks for I/O\nRunning -> Terminated: exits\nRunning -> Ready: time up\nWaiting -> Ready: I/O done" },
    { name: "Three-tier web application", course: "Computer architecture", type: "layers", text: "# Three-tier web application\nBrowser: Shows pages and sends requests over HTTPS.\nLoad balancer: Shares requests between servers.\nWeb server 1: Checks who is asking, applies the rules and builds the answer.\nWeb server 2: A second copy, so one can fail or be updated.\nCache: Keeps answers that are asked for often.\nDatabase: Keeps the records that must not be lost.\nBrowser -> Load balancer: HTTPS\nLoad balancer -> Web server 1\nLoad balancer -> Web server 2\nWeb server 1 -> Cache\nWeb server 1 -> Database: SQL\nWeb server 2 -> Cache\nWeb server 2 -> Database: SQL" },
    { name: "Small campus network", course: "ICT 305", type: "layers", text: "# Small campus network\nInternet: Networks outside the campus.\nRouter: Joins the campus network to the Internet and chooses paths.\nFirewall: Lets through only traffic the rules allow.\nCore switch: Passes frames quickly between parts of the campus.\nLibrary switch: Joins the library's computers.\nLab switch: Joins the laboratory's computers.\nAccess point: Joins phones and laptops by Wi-Fi.\nServers: Hold shared files and services.\nInternet -> Router\nRouter -> Firewall\nFirewall -> Core switch\nCore switch -> Library switch\nCore switch -> Lab switch\nCore switch -> Access point\nCore switch -> Servers" },
    { name: "Water treatment", course: "Engineering", type: "process", text: "# Water treatment\nScreening: Bars and nets remove leaves and rubbish.\nCoagulation: Alum is added, so fine particles stick together.\nSedimentation: The heavy clumps settle to the bottom.\nFiltration: Water passes through sand and gravel, which hold back small particles.\nChlorination: Chlorine kills germs before the water is stored.\nStorage: Clean water is kept covered and sent to homes." },
    { name: "Arms of government", course: "Government", type: "concept", text: "# Arms of government\nLegislature: Makes laws.\nExecutive: Carries out laws and runs the country.\nJudiciary: Interprets laws and settles disputes.\nLegislature -> Executive: approves budget\nExecutive -> Legislature: may veto bills\nJudiciary -> Legislature: may void laws\nExecutive -> Judiciary: appoints judges" }
  ];

  const diagrams = { TYPES, LIMIT, TEMPLATES, parse, layout, order, simplify, svg, fromNote };
  if (typeof module !== "undefined" && module.exports) module.exports = diagrams;
  else root.GradePathDiagrams = diagrams;
})(globalThis);
