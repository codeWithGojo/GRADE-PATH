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
    const bar = h("div", { className: "box-bar" }, h("strong", { textContent: app.brand ? app.brand.name : "GradePath Student" }), note, exam, online);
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
    const tile = (title, text, page) => { const node = button("", () => page ? window.GP.go(page) : openExam(), "app-tile"); node.append(h("strong", { textContent: title }), h("span", { textContent: text })); return node; };
    const start = h("section", { className: "app-start" }, tile("Read", "Notes, laws and formulas for each topic", "topics"), tile("Practise", "Questions with explanations", "practice"), tile("Take a mock", "A timed JAMB CBT, scored out of 400", "cbt"), tile("School exam", app.school ? "Open your school's exam page" : "Join your school's exam server", ""));
    start.setAttribute("aria-label", "Start here");
    document.getElementById("overview")?.prepend(start);
    const foot = document.querySelector(".workspace-footer span:last-child");
    if (foot) foot.textContent = "Your work is saved on this computer.";

    async function update() {
      try { const { update: state } = await call("state"); if (state?.status === "ready" && !bar.querySelector(".app-update")) bar.insertBefore(button("Restart to update", () => call("update", {}).catch(error => { note.textContent = error.message; }), "app-update"), exam); } catch { /* try again later */ }
    }
    update(); setInterval(update, 10 * 60_000);
  });
})();
