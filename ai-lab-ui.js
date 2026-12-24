/* AI Testing Lab page. Missions and checking logic live in ai-lab.js; this file draws them.
   Students only type data (numbers, text, true/false); nothing they type is executed. */
(function () {
  "use strict";
  const { byId, el, onPage } = GP;
  const Lab = window.GradePathAiLab;
  const KEY = "gradepath-ailab-v1";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
  const save = data => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage full */ } };
  let progress = load();
  let current = progress.current && Lab.missions.some(m => m.id === progress.current) ? progress.current : Lab.missions[0].id;
  const tests = {};   // mission id → rows of { args: {}, expected }

  const done = id => Boolean(progress.done?.[id]);
  function markDone(id) {
    progress.done = { ...progress.done, [id]: true };
    save(progress);
    renderList();
  }

  function renderList() {
    const count = Lab.missions.filter(m => done(m.id)).length;
    byId("ailab-progress").textContent = count + " of " + Lab.missions.length + " bugs caught";
    byId("ailab-list").replaceChildren(...Lab.missions.map((mission, index) => {
      const li = el("li");
      const button = el("button", undefined, "ailab-pick");
      button.type = "button";
      if (mission.id === current) button.setAttribute("aria-current", "true");
      button.append(el("span", done(mission.id) ? "✓" : String(index + 1), "ailab-num" + (done(mission.id) ? " is-done" : "")), el("span", mission.title, "ailab-name"), el("span", mission.level, "ailab-level"));
      button.addEventListener("click", () => { current = mission.id; progress.current = current; save(progress); renderList(); renderMission(); byId("ailab-mission").focus?.(); });
      li.append(button);
      return li;
    }));
  }

  function header(mission) {
    const head = el("header", undefined, "ailab-head");
    head.append(el("span", mission.level + (done(mission.id) ? " · Caught" : ""), "tag" + (done(mission.id) ? " ailab-caught" : "")), el("h2", mission.title), el("p", mission.brief));
    const spec = el("div", undefined, "ailab-spec");
    spec.append(el("strong", mission.kind === "claims" ? "Your task" : "Specification (what it should do)"), el("p", mission.spec));
    return [head, spec];
  }

  function solved(mission, extra) {
    const box = el("div", undefined, "ailab-solved");
    box.append(el("h3", mission.kind === "claims" ? "Checked" : "Bug caught"), el("p", mission.bug), el("p", undefined, "ailab-lesson"));
    box.lastChild.append(el("strong", "Tester's lesson: "), document.createTextNode(mission.lesson));
    if (extra) box.append(extra);
    const next = Lab.missions[Lab.missions.findIndex(m => m.id === mission.id) + 1];
    if (next) { const go = el("button", "Next mission: " + next.title, "primary"); go.type = "button"; go.addEventListener("click", () => { current = next.id; progress.current = current; save(progress); renderList(); renderMission(); }); box.append(go); }
    return box;
  }

  function renderCode(mission) {
    const card = byId("ailab-mission");
    const code = el("figure", undefined, "ailab-code");
    code.append(el("figcaption", "Written by an AI"), Object.assign(el("pre", mission.aiCode), { tabIndex: 0 }));
    const rows = tests[mission.id] ||= [{ args: {}, expected: "" }];
    const table = el("div", undefined, "ailab-tests");
    const draw = () => {
      table.replaceChildren(...rows.map((row, i) => {
        const line = el("div", undefined, "ailab-row");
        line.append(el("span", "Test " + (i + 1), "ailab-row-label"));
        for (const input of mission.inputs) {
          const label = el("label", undefined, "ailab-field");
          const field = el("input");
          field.type = "text";
          field.inputMode = input.type === "number" ? "decimal" : "text";
          field.value = row.args[input.name] ?? "";
          field.addEventListener("input", () => { row.args[input.name] = field.value; });
          label.append(el("span", input.label), field);
          line.append(label);
        }
        const expected = el("label", undefined, "ailab-field ailab-expected");
        let control;
        if (mission.output === "boolean") {
          control = el("select");
          control.append(new Option("Choose…", ""), new Option("true", "true"), new Option("false", "false"));
        } else { control = el("input"); control.type = "text"; control.inputMode = mission.output === "number" ? "decimal" : "text"; }
        control.value = row.expected ?? "";
        control.addEventListener("input", () => { row.expected = control.value; });
        control.addEventListener("change", () => { row.expected = control.value; });
        expected.append(el("span", "Should give"), control);
        line.append(expected);
        if (rows.length > 1) {
          const remove = el("button", "Remove", "quiet ailab-remove"); remove.type = "button"; remove.setAttribute("aria-label", "Remove test " + (i + 1));
          remove.addEventListener("click", () => { rows.splice(i, 1); draw(); });
          line.append(remove);
        }
        return line;
      }));
    };
    draw();
    const actions = el("div", undefined, "actions");
    const add = el("button", "+ Add a test"); add.type = "button";
    add.addEventListener("click", () => { if (rows.length < 10) { rows.push({ args: {}, expected: "" }); draw(); table.querySelector(".ailab-row:last-child input")?.focus(); } });
    const run = el("button", "Run my tests", "primary"); run.type = "submit";
    const hint = el("button", "Hint", "quiet"); hint.type = "button";
    actions.append(add, run, hint);
    const out = el("div", undefined, "ailab-results"); out.setAttribute("role", "status");
    hint.addEventListener("click", () => { hint.replaceWith(el("p", "Hint: " + mission.hint, "ailab-hint")); });
    const form = el("form", undefined, "ailab-form");
    form.append(el("h3", "Your tests"), el("p", "For each test, type the input and what the specification says the answer should be. Then run your tests against the AI's code.", "help"), table, actions, out);
    form.addEventListener("submit", event => {
      event.preventDefault();
      const result = Lab.evaluate(mission, rows);
      out.replaceChildren(...result.results.map((r, i) => {
        const line = el("p", undefined, "ailab-result " + (r.error ? "is-error" : !r.valid ? "is-invalid" : r.catches ? "is-caught" : "is-pass"));
        const show = value => typeof value === "string" ? "\"" + value + "\"" : String(value);
        line.textContent = "Test " + (i + 1) + ": " + (r.error ? r.error
          : !r.valid ? "Check your expected answer. By the specification it should be " + show(r.reference) + ", not " + show(r.expected) + "."
            : r.catches ? "Bug caught! The AI's code gave " + show(r.ai) + " but the right answer is " + show(r.expected) + "."
              : "Passed. The AI's code got this one right (" + show(r.ai) + "). Try a harder case.");
        return line;
      }));
      if (result.bugFound) {
        if (!done(mission.id)) markDone(mission.id);
        form.after(solved(mission));
        run.disabled = true;
      }
    });
    card.replaceChildren(...header(mission), code, form);
    if (done(mission.id)) card.append(solved(mission));
  }

  function renderClaims(mission) {
    const card = byId("ailab-mission");
    const answers = {};
    const answer = el("figure", undefined, "ailab-code ailab-chat");
    answer.append(el("figcaption", "The AI chatbot's answer"), el("p", mission.claims.map(c => c.text).join(" ")));
    const list = el("ol", undefined, "ailab-claims");
    mission.claims.forEach((claim, i) => {
      const li = el("li");
      const group = el("div", undefined, "ailab-toggle");
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", "Claim " + (i + 1));
      for (const [label, value] of [["True", true], ["False", false]]) {
        const b = el("button", label); b.type = "button"; b.setAttribute("aria-pressed", "false");
        b.addEventListener("click", () => { answers[i] = value; group.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); });
        group.append(b);
      }
      li.append(el("p", claim.text), group);
      list.append(li);
    });
    const out = el("div", undefined, "ailab-results"); out.setAttribute("role", "status");
    const check = el("button", "Check my answers", "primary"); check.type = "button";
    check.addEventListener("click", () => {
      const result = Lab.markClaims(mission, answers);
      if (!result.complete) { out.replaceChildren(el("p", "Mark every claim as true or false first (" + result.answered + " of " + result.total + " done).", "ailab-result is-error")); return; }
      list.querySelectorAll("li").forEach((li, i) => {
        li.classList.toggle("is-right", result.marked[i].correct);
        li.classList.toggle("is-wrong", !result.marked[i].correct);
        li.querySelector(".ailab-why")?.remove();
        li.append(el("p", (result.marked[i].correct ? "✓ " : "✗ ") + result.marked[i].why, "ailab-why"));
      });
      out.replaceChildren(el("p", "You got " + result.correct + " of " + result.total + " right.", "ailab-result " + (result.correct === result.total ? "is-caught" : "is-invalid")));
      if (result.correct === result.total) { if (!done(mission.id)) markDone(mission.id); card.querySelector(".ailab-solved")?.remove(); card.append(solved(mission)); }
    });
    card.replaceChildren(...header(mission), answer, list, check, out);
  }

  function renderMission() {
    const mission = Lab.missions.find(m => m.id === current);
    byId("ailab-mission").tabIndex = -1;
    if (mission.kind === "claims") renderClaims(mission); else renderCode(mission);
  }

  renderList();
  renderMission();
  onPage(page => { if (page === "coding") renderList(); });
})();
