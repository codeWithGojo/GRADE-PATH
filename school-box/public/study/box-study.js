/* Runs before the GradePath site inside School Box. Puts this student's saved work in the browser, then saves changes
   back to the exam server. On a shared lab computer, the last student's work is cleared first. */
(function () {
  "use strict";
  const box = window.GradePathBox, OWNER = "box-owner", BASE = "box-base", DIRTY = "box-dirty", UNSENT = "box-unsent-";
  const mine = key => !key.startsWith("box-");
  const snapshot = () => Object.fromEntries(Object.keys(localStorage).filter(mine).map(key => [key, localStorage.getItem(key)]));
  const set = Storage.prototype.setItem, remove = Storage.prototype.removeItem;
  const clear = () => { for (const key of Object.keys(localStorage).filter(mine)) localStorage.removeItem(key); sessionStorage.clear(); };
  const fill = data => { for (const [key, value] of Object.entries(data || {})) localStorage.setItem(key, value); };

  const owner = localStorage.getItem(OWNER), local = Number(localStorage.getItem(BASE));
  if (owner !== box.id) {
    /* Work the server never received is kept for its owner, not thrown away. */
    if (owner && localStorage.getItem(DIRTY)) localStorage.setItem(UNSENT + owner, JSON.stringify({ base: local, data: snapshot() }));
    clear();
    const unsent = JSON.parse(localStorage.getItem(UNSENT + box.id) || "null");
    localStorage.removeItem(UNSENT + box.id);
    const keep = unsent && unsent.base === box.base;
    fill(keep ? unsent.data : box.work);
    if (keep) localStorage.setItem(DIRTY, "1"); else localStorage.removeItem(DIRTY);
    localStorage.setItem(OWNER, box.id);
  } else if (local !== box.base) { clear(); fill(box.work); localStorage.removeItem(DIRTY); } // newer work came from another device
  localStorage.setItem(BASE, String(box.base));
  delete box.work;

  let timer = 0, saving = false, stopped = false, note = null;
  const say = text => { if (note) note.textContent = text; };
  async function save() {
    clearTimeout(timer);
    if (saving || stopped || !localStorage.getItem(DIRTY)) return;
    saving = true;
    remove.call(localStorage, DIRTY);
    try {
      const response = await fetch("/api/box/work", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ base: Number(localStorage.getItem(BASE)), data: snapshot() }) });
      const result = await response.json().catch(() => ({}));
      if (response.ok) { set.call(localStorage, BASE, String(result.base)); say("Saved"); }
      else if ([401, 409].includes(response.status)) { stopped = true; set.call(localStorage, DIRTY, "1"); say(response.status === 409 ? "You're also working on another device. Reload to get the newest work." : result.error); }
      else { set.call(localStorage, DIRTY, "1"); say(result.error || "Not saved yet"); }
    } catch { set.call(localStorage, DIRTY, "1"); say("Not saved yet. Trying again."); timer = setTimeout(save, 8000); }
    saving = false;
    if (localStorage.getItem(DIRTY) && !stopped) timer = setTimeout(save, 8000);
  }
  function changed(storage, key) {
    if (storage !== localStorage || !mine(String(key)) || stopped) return;
    set.call(localStorage, DIRTY, "1");
    clearTimeout(timer); timer = setTimeout(save, 1500);
  }
  Storage.prototype.setItem = function (key, value) { const same = this.getItem(key) === String(value); set.call(this, key, value); if (!same) changed(this, key); };
  Storage.prototype.removeItem = function (key) { const had = this.getItem(key) !== null; remove.call(this, key); if (had) changed(this, key); };
  document.addEventListener("visibilitychange", () => { if (document.hidden) save(); });

  /* An exam opening closes this room, even on a page that was already on the screen. */
  async function check() {
    try { const response = await fetch("/api/box/state"); if ([401, 423].includes(response.status)) { await save(); location.reload(); } } catch { /* server off: keep studying */ }
  }
  setInterval(check, 15000);

  const examPage = () => location.protocol + "//" + location.hostname + ":" + box.examPort + "/";
  document.addEventListener("DOMContentLoaded", () => {
    const bar = document.createElement("div"), who = document.createElement("strong"), leave = document.createElement("button");
    bar.className = "box-bar"; bar.setAttribute("role", "region"); bar.setAttribute("aria-label", "Study room");
    who.textContent = "Study room · " + box.name;
    note = document.createElement("span"); note.setAttribute("role", "status");
    leave.type = "button"; leave.textContent = "Save and leave";
    leave.addEventListener("click", async () => {
      leave.disabled = true;
      await save();
      if (localStorage.getItem(DIRTY) && !window.confirm("Your latest work isn't saved on the exam server yet. Leave anyway?")) { leave.disabled = false; return; }
      stopped = true;
      const unsent = localStorage.getItem(DIRTY);
      await fetch("/api/box/leave", { method: "POST" }).catch(() => {});
      if (!unsent) { clear(); remove.call(localStorage, OWNER); }
      location.href = examPage();
    });
    bar.append(who, note, leave);
    document.body.prepend(bar);
    window.GradePathBrand?.apply(box.brand, { tokens: "site", logos: ".topbar .wordmark, .sidebar .wordmark" });
    const foot = document.querySelector(".workspace-footer span:last-child");
    if (foot) foot.textContent = "Your work is saved on your school's exam server.";
    if (localStorage.getItem(DIRTY)) save();
  });
})();
