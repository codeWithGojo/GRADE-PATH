(function () {
  "use strict";
  const { C, byId, el, state, commit, status } = GP;
  const ideas = window.GradePathProjectIdeas || [];
  /* Area and difficulty filters are built from the ideas themselves. */
  for (const [id, values] of [["project-area", [...new Set(ideas.map(idea => idea[1]))]], ["project-level", ["Beginner", "Intermediate", "Advanced"].filter(level => ideas.some(idea => idea[2] === level))]]) {
    const select = byId(id);
    select.replaceChildren(select.options[0], ...values.map(value => new Option(value, value)));
  }
  const field = id => byId(id).value.trim();
  /* Dev Boyz, who make GradePath, help students with their projects. Their form takes the topic from the address. */
  const HELP = "https://dev-boyz.vercel.app/projects.html";
  const helpUrl = title => (title ? HELP + "?topic=" + encodeURIComponent(title) : HELP) + "#contact";
  const button = (label, fn) => GP.clickButton(label, fn, "quiet");

  function showIdeas() {
    const list = byId("project-ideas");
    const area = field("project-area");
    const level = field("project-level");
    const matches = ideas.filter(idea => (!area || idea[1] === area) && (!level || idea[2] === level));
    GP.showSome(list, matches, ([title, category, difficulty, budget, time, description]) => {
      const item = el("article", undefined, "project-idea");
      const actions = el("div", undefined, "actions");
      actions.append(button("Use this idea", () => {
        byId("project-title").value = title;
        showHelp();
        byId("project-title").focus();
      }));
      const help = GP.link("Get help with this", helpUrl(title), "button quiet");
      help.setAttribute("aria-label", "Get help with this from Dev Boyz: " + title + " (opens in a new tab)");
      actions.append(help);
      item.append(el("h3", title), el("p", [category, difficulty, budget, time].join(" · "), "project-meta"), el("p", description), actions);
      return item;
    }, "No ideas match these filters.");
  }

  function showMilestones() {
    const list = byId("project-milestones");
    list.replaceChildren();
    if (!state.project.milestones.length) list.append(el("p", "Add a milestone to start tracking your work.", "empty"));
    for (const milestone of state.project.milestones) {
      const row = el("div", undefined, "project-milestone");
      const label = el("label", undefined, "check");
      const checkbox = el("input");
      checkbox.type = "checkbox";
      checkbox.checked = milestone.done;
      checkbox.addEventListener("change", () => {
        milestone.done = checkbox.checked;
        commit();
      });
      label.append(checkbox, document.createTextNode(milestone.title + (milestone.date ? " · " + C.dateText(milestone.date) : "")));
      const remove = button("Remove", () => {
        state.project.milestones = state.project.milestones.filter(item => item !== milestone);
        commit();
        showMilestones();
        byId("project-milestone").focus();
      });
      remove.setAttribute("aria-label", "Remove milestone " + milestone.title);
      row.append(label, remove);
      list.append(row);
    }
  }

  byId("project-plan").addEventListener("submit", event => {
    event.preventDefault();
    const title = field("project-title");
    const milestone = field("project-milestone");
    if (!title) return status("project-status", "Enter a project title.", "error");
    if (milestone && state.project.milestones.length >= 30) return status("project-status", "Remove a milestone before adding another.", "error");
    const date = field("project-date");
    if (date && !milestone) return status("project-status", "Enter a milestone for the due date.", "error");
    state.project.title = title;
    if (milestone) state.project.milestones.push({ id: C.id(), title: milestone, date, done: false });
    const saved = commit();
    byId("project-milestone").value = "";
    byId("project-date").value = "";
    showMilestones();
    status("project-status", saved ? "Project plan saved on this device." : "Export a backup to keep this change.", saved ? "success" : "error");
  });


  function loadPlan() {
    byId("project-title").value = state.project.title;
    byId("project-milestone").value = "";
    byId("project-date").value = "";
    status("project-status", "");
    showHelp();
    showMilestones();
  }

  /* The student's own title goes along only when they follow the link. */
  const showHelp = () => { byId("project-help").href = helpUrl(field("project-title")); };
  byId("project-title").addEventListener("input", showHelp);
  for (const id of ["project-area", "project-level"]) byId(id).addEventListener("change", showIdeas);
  window.addEventListener("gradepath-import", loadPlan);
  showIdeas();
  loadPlan();
})();
