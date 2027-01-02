/* Step-by-step solver (/problem-solver). Common problems are worked out here by rule and checked; anything else, and photos, go to the AI tutor when it is on. */
(function () {
  "use strict";
  const host = document.getElementById("solver-host"), S = window.GradePathStudy, Solver = window.GradePathSolver, GP = window.GP, Kit = window.GradePathKit;
  if (!host || !S || !Solver) return;
  const { h, button, status } = Kit;
  let image = "", result = null, shown = 0, oneByOne = false;
  const question = h("textarea", { rows: 3, maxLength: 1500, placeholder: "3x + 5 = 20" }), course = h("input", { maxLength: 24, placeholder: "MTH 102", autocomplete: "off" }), line = status(), out = h("div", { className: "st-stack" }), photo = h("div", { className: "st-stack" });
  const file = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp" });

  /* A phone photo is made small enough to send, and loses its location data on the way. */
  async function shrink(chosen) {
    if (!/^image\/(png|jpeg|webp)$/.test(chosen.type)) throw new Error("Choose a JPG, PNG or WebP picture.");
    if (chosen.size > 20_000_000) throw new Error("Choose a picture smaller than 20 MB.");
    let picture; try { picture = await createImageBitmap(chosen); } catch { throw new Error("That picture couldn't be opened."); }
    for (const [size, quality] of [[1800, .85], [1400, .8], [1000, .7]]) {
      const k = Math.min(1, size / Math.max(picture.width, picture.height)), canvas = h("canvas", { width: Math.round(picture.width * k), height: Math.round(picture.height * k) }), pen = canvas.getContext("2d");
      pen.fillStyle = "#fff"; pen.fillRect(0, 0, canvas.width, canvas.height); pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", quality); if (data.length < 1_350_000) return data;
    }
    throw new Error("That picture is too detailed to send. Crop it to one question.");
  }
  function drawPhoto() {
    const why = S.ai.why();
    if (why) { photo.replaceChildren(h("p", { className: "st-note" }, why + " You can still type a question to solve. Photos and word problems need the tutor.")); return; }
    photo.replaceChildren(h("label", { className: "field" }, "Photo of the question (optional)", file, h("span", { className: "help" }, "Printed or handwritten. One question, in good light. It is sent to the AI tutor and not stored by GradePath.")));
    if (image) photo.append(h("img", { className: "st-image", src: image, alt: "The photo you chose" }), button("Remove photo", () => { image = ""; file.value = ""; drawPhoto(); }));
  }
  file.addEventListener("change", () => Kit.act(line, async () => { image = file.files[0] ? await shrink(file.files[0]) : ""; drawPhoto(); }, ""));

  function solve() {
    const text = question.value.trim();
    if (image) return ask();
    try { result = { ...Solver.solve(text), question: text, by: "rule" }; line.say("Solved and checked.", "success"); shown = oneByOne ? 1 : result.steps.length; draw(); }
    catch (error) {
      if (!S.ai.why() && text) return ask();
      result = null; out.replaceChildren(); line.say(error.message, "error");
    }
  }
  const ask = fresh => Kit.act(line, async () => {
    const text = question.value.trim(), r = await S.ai.ask({ mode: "solve", question: text || "Solve the question in the picture.", course: course.value.trim(), image, level: GP.state.university?.profile?.level || "" }, { fresh });
    const { steps, final, read, unclear, check, other, formulas, mistakes, similar } = r.result;
    result = { by: "ai", title: "Worked by the AI tutor", question: text || read, read: image ? read : "", unclear, steps, answer: final, check, other, formulas, mistakes, similar, summary: r.answer };
    shown = oneByOne ? 1 : steps.length; draw();
  }, "Done. Check it against your own working.");

  function step(s, i) {
    const extra = h("div", { className: "st-stack" }), tell = status();
    return h("li", {}, h("div", {}, h("strong", {}, s.do), s.math ? h("p", { className: "st-math" }, s.math) : null, h("p", {}, s.why), extra,
      h("div", { className: "st-tools" }, s.simple ? button("Say it more simply", event => { extra.replaceChildren(h("p", { className: "st-about" }, s.simple)); event.currentTarget.remove(); }, "quiet") : null,
        !S.ai.why() ? button("Ask about this step", () => { const q = h("input", { maxLength: 300, placeholder: "Why did we divide by 2?" }); extra.replaceChildren(h("label", { className: "field" }, "Your question about step " + (i + 1), q), h("div", { className: "actions" }, button("Ask", event => Kit.act(tell, async () => {
          const r = await S.ai.ask({ mode: "explain", question: "About this step of a worked solution: " + (q.value.trim() || "Explain this step again."), previous: [{ question: result.question, answer: s.do + "\n" + s.math + "\n" + s.why }] }); extra.replaceChildren(h("p", { className: "st-about st-math" }, r.answer));
        }, "", event.currentTarget))), tell.el); q.focus(); }, "quiet") : null)));
  }
  function draw() {
    const r = result, all = shown >= r.steps.length, list = (title, items) => items?.length ? h("section", { className: "st-stack" }, h("h3", {}, title), h("ul", {}, items.map(t => h("li", {}, t)))) : null, say = status();
    S.put(out, h("h2", { tabIndex: -1 }, r.title), h("p", { className: "st-math" }, r.question),
      r.by === "ai" ? h("p", { className: "notice" }, "An AI wrote this. It can be wrong, so check each step.") : null,
      r.read ? h("div", { className: "notice" }, h("p", {}, "Read from your photo: " + r.read + (r.unclear ? " Not clear: " + r.unclear : "")), button("Correct what it read", () => { question.value = r.read; image = ""; file.value = ""; drawPhoto(); question.focus(); })) : null,
      r.formulas?.length ? h("p", {}, h("strong", {}, "Formula: "), h("span", { className: "st-math" }, r.formulas.join("   ·   "))) : null,
      r.steps.length ? h("ol", { className: "st-steps" }, r.steps.slice(0, shown).map(step)) : h("p", {}, r.summary || ""),
      all ? null : h("div", { className: "actions" }, button("Next step (" + shown + " of " + r.steps.length + ")", () => { shown++; draw(); out.querySelector(".st-steps li:last-child").scrollIntoView({ block: "nearest" }); }, "primary"), button("Show all", () => { shown = r.steps.length; draw(); })),
      all && r.answer ? h("div", { className: "st-answer" }, h("span", {}, "Final answer"), h("strong", {}, r.answer), r.check ? h("p", {}, "Check: " + r.check) : null) : null,
      all && r.other ? h("section", { className: "st-stack" }, h("h3", {}, "Another way"), h("p", {}, r.other)) : null, all ? list("Common mistakes", r.mistakes) : null,
      all && r.similar?.length ? h("section", { className: "st-stack" }, h("h3", {}, "Practise with similar problems"), h("p", { className: "st-note" }, "Try one on paper first, then press it to see the steps."), h("div", { className: "st-chips" }, r.similar.map(q => button(q, () => { question.value = q; image = ""; solve(); out.querySelector("h2")?.focus(); })))) : null,
      h("div", { className: "actions" }, button("Save this solution", event => Kit.act(say, async () => { S.keep({ kind: "solution", ref: "q:" + r.question.slice(0, 110), title: r.question || r.title, course: course.value.trim(), topic: r.title, data: { ...r, summary: r.summary || "" } }); }, "Saved.", event.currentTarget)), button("Open saved items", () => GP.go("saved"), "quiet"), r.by === "ai" ? button("Solve it again", () => ask(true), "quiet") : null), say.el);
  }

  S.page("solver", (asked, first) => {
    if (first) {
      const mode = h("input", { type: "checkbox", onchange: event => { oneByOne = event.target.checked; if (result) { shown = oneByOne ? 1 : result.steps.length; draw(); } } });
      host.replaceChildren(h("form", { className: "st-stack", onsubmit: event => { event.preventDefault(); solve(); } }, h("div", { className: "fields two" }, h("label", { className: "field" }, "Your question", question), h("label", { className: "field" }, "Course or subject (optional)", course)), photo,
        h("label", { className: "ws-check" }, mode, " Show one step at a time"), h("div", { className: "actions" }, h("button", { type: "submit", className: "primary" }, "Work it out")), line.el), out,
      h("section", { className: "st-stack" }, h("h3", {}, "Examples you can press"), h("div", { className: "st-chips" }, Solver.EXAMPLES.map(([name, text]) => button(name, () => { question.value = text; image = ""; file.value = ""; drawPhoto(); solve(); })))));
      drawPhoto(); window.addEventListener("gradepath-session", drawPhoto);
    }
    if (asked?.saved) { const item = S.saved("solution").find(x => x.id === asked.saved); if (item?.data?.steps) { result = item.data; question.value = result.question; course.value = item.course; shown = result.steps.length; draw(); } }
    else if (asked?.question) { question.value = asked.question; course.value = asked.course || ""; solve(); }
  });
})();
