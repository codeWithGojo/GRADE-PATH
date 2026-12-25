/* Signing in and out of School Box online. It uses the same GradePath account and the same server checks as the rest of the site. */
(function () {
  "use strict";
  const K = window.GradePathKit, $ = id => document.getElementById(id), { h, api, form } = K;
  const announce = session => window.dispatchEvent(new CustomEvent("gradepath-session", { detail: session }));

  function gate(session) {
    const closed = session.online && session.schoolsOpen === false; // signing in would lead nowhere
    $("sb-boot").hidden = true; $("sb-app").hidden = true; $("sb-gate").hidden = false; document.title = (closed ? "Not open yet" : "Sign in") + " | GradePath School Box";
    $("sb-gate-title").textContent = closed ? "School accounts aren't open yet" : "Sign in to your school";
    const body = closed ? [h("p", {}, "GradePath is still getting them ready. Until then, a school can run exams with School Box for Windows."), h("div", { className: "actions" }, h("a", { className: "button primary", href: "/download" }, "See School Box for Windows"))]
      : !session.online ? [h("p", { className: "notice" }, "School Box can't reach GradePath. Check your internet and try again."), h("div", { className: "actions" }, K.button("Try again", start, "primary"))]
      : [form({ submit: "Sign in", keep: true, done: "", fields: [{ name: "email", label: "Email", type: "email", required: true, max: 120, autocomplete: "username" }, { name: "password", label: "Password", type: "password", required: true, max: 200, autocomplete: "current-password" }],
        onsubmit: async v => { enter(await api("/login", "POST", v)); } }), h("p", { className: "help" }, "New here, or forgot your password? ", h("a", { href: "/account" }, "Open your GradePath account"), ", then come back to this page.")];
    $("sb-gate-body").replaceChildren(...body);
  }
  function enter(session) {
    /* A school kept on this computer (School Box for Windows): the owner is already in, and pages that need the internet are left out. */
    document.body.classList.toggle("sb-here", Boolean(session.thisComputer));
    if (session.thisComputer) document.querySelector("#sa-invite-form button[type=submit]").textContent = "Add";
    if (!session.account || session.schoolsOpen === false) { gate(session); return; }
    $("sb-gate-body").replaceChildren(); $("sb-boot").hidden = true; $("sb-gate").hidden = true; $("sb-app").hidden = false;
    $("sb-who").textContent = session.account.name || session.account.email;
    announce(session);
  }
  async function start() {
    let session; try { session = await api("/status"); } catch { session = { online: false, account: null }; }
    enter(session);
  }
  $("sb-out").addEventListener("click", async () => { try { await api("/logout", "POST", {}); } catch { /* the page is reloaded either way and shows what is true */ } location.replace("/school"); });

  start();
})();
