/* GradePath Student's own parts of the page: the bar at the top, joining a school's exam server, and the quick start. */
(function () {
  "use strict";
  const app = window.GradePathApp;
  const h = (tag, props, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children.filter(Boolean)); return node; };
  const button = (text, run, className = "") => { const node = h("button", { type: "button", textContent: text, className }); node.addEventListener("click", run); return node; };
  async function call(path, body) {
    const response = await fetch("/api/app/" + path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Something went wrong. Try again.");
    return data;
  }

  document.addEventListener("DOMContentLoaded", () => {
    window.GradePathBrand.apply(app.brand, { tokens: "site", logos: ".sidebar .wordmark" });
    const note = h("span", { role: "status" }), exam = button("School exam", openExam), online = button("GradePath online", () => call("online", {}).catch(() => {}));
    const renew = button("Check for updates", pressUpdate);
    const bar = h("div", { className: "box-bar" }, h("strong", { textContent: app.brand ? app.brand.name : "GradePath Student" }), note, exam, online, renew);
    bar.setAttribute("role", "region"); bar.setAttribute("aria-label", "GradePath Student");
    document.body.prepend(bar);

    /* ---------- the school's exam server ---------- */
    const address = h("input", { id: "app-address", autocomplete: "off", spellcheck: false, placeholder: "192.168.1.20:3000", required: true });
    const problem = h("p", { className: "status", role: "status" }), join = h("button", { type: "submit", className: "primary", textContent: "Join" });
    const leave = button("Forget this school", async () => { try { await call("leave", {}); location.reload(); } catch (error) { problem.textContent = error.message; } });
    const form = h("form", {}, h("h2", { id: "app-join-title", textContent: "Join your school's exam" }), h("p", { textContent: "Connect to your school's Wi-Fi first. Then type the address shown on the School Box screen. Sign in there with the login ID and PIN your school gave you." }),
      h("label", { textContent: "Address " }, address), problem, h("div", { className: "actions" }, join, button("Cancel", () => dialog.close()), leave));
    const dialog = h("dialog", { className: "app-join" }, form);
    dialog.setAttribute("aria-labelledby", "app-join-title");
    form.addEventListener("submit", async event => {
      event.preventDefault();
      join.disabled = true; problem.textContent = "Looking for the School Box…";
      try {
        const before = JSON.stringify(app.brand), state = await call("school", { address: address.value });
        dialog.close();
        if (JSON.stringify(state.brand) !== before) location.reload(); else app.school = state.school;
      } catch (error) { problem.textContent = error.message; }
      join.disabled = false;
    });
    document.body.append(dialog);
    function openExam() { problem.textContent = ""; address.value = app.school ? app.school.address.replace("http://", "") : ""; leave.hidden = !app.school; dialog.showModal(); }

    /* ---------- quick start, at the top of the overview ---------- */
    const icon = path => { const box = document.createElement("template"); box.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>'; return box.content.firstChild; };
    const ICONS = { topics: "M4 5.5A2 2 0 0 1 6 3.5h13v14H6a2 2 0 0 0-2 2zM4 19.5a2 2 0 0 0 2 1h13v-3M8.5 8h6", practice: "m5 19 1-4L16.5 4.5l3 3L9 18zM13 20h7", cbt: "M12 7.5V12l3 2M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17", exam: "M3 10.5 12 5l9 5.5M5 11v8.5h14V11M10 19.5V14h4v5.5" };
    const tile = (title, text, page) => { const node = button("", () => page ? window.GP.go(page) : openExam(), "app-tile"); node.append(icon(ICONS[page || "exam"]), h("strong", { textContent: title }), h("span", { textContent: text })); return node; };
    const start = h("section", { className: "app-start" }, tile("Read", "Notes, laws and formulas for each topic", "topics"), tile("Practise", "Questions with explanations", "practice"), tile("Take a mock", "A timed JAMB CBT, scored out of 400", "cbt"), tile("School exam", app.school ? "Open your school's exam page" : "Join your school's exam server", ""));
    start.setAttribute("aria-label", "Start here");
    document.getElementById("overview")?.prepend(start);
    const foot = document.querySelector(".workspace-footer span:last-child");
    if (foot) foot.textContent = "Your work is saved on this computer.";

    /* ---------- updates: found and downloaded by themselves, and whenever the student asks ---------- */
    let asked = false, latest = null, timer = 0;
    function showUpdate(state) {
      latest = state;
      const status = state?.status || "unavailable", busy = status === "checking" || status === "downloading";
      renew.textContent = status === "ready" ? "Restart to update" : status === "checking" ? "Checking…" : status === "downloading" ? "Downloading update" : "Check for updates";
      renew.classList.toggle("app-update", status === "ready");
      renew.disabled = busy;
      if (asked) note.textContent = {
        ready: "Version " + state?.version + " is ready. Your work stays on this computer.",
        checking: "Looking for a new version…",
        downloading: "Downloading version " + state?.version + ": " + state?.percent + "%",
        current: "You have the newest version" + (app.version ? " (" + app.version + ")" : "") + ".",
        unavailable: "This copy can't update itself. Get the newest one from the GradePath download page."
      }[status] || state.error || "";
      clearTimeout(timer);
      timer = setTimeout(poll, busy ? 1500 : 10 * 60_000);
    }
    async function poll() { try { showUpdate((await call("state")).update); } catch { timer = setTimeout(poll, 60_000); } }
    async function pressUpdate() {
      asked = true;
      try {
        if (latest?.status === "ready") return void await call("update", {});
        showUpdate({ ...latest, status: "checking" });
        showUpdate((await call("check-update", {})).update);
      } catch (error) { note.textContent = error.message; renew.disabled = false; }
    }
    poll();
  });
})();
