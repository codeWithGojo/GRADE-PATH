/* Signing in and out of School Box online. It uses the same GradePath account and the same server checks as the rest of the site. */
(function () {
  "use strict";
  const K = window.GradePathKit, $ = id => document.getElementById(id), { h, api, form } = K;
  const announce = session => window.dispatchEvent(new CustomEvent("gradepath-session", { detail: session }));

  function gate(session) {
    $("sb-app").hidden = true; $("sb-gate").hidden = false; document.title = "Sign in | GradePath School Box";
    const body = !session.online ? [h("p", { className: "notice" }, "School Box can't reach GradePath. Check your internet and try again."), h("div", { className: "actions" }, K.button("Try again", start, "primary"))]
      : [form({ submit: "Sign in", keep: true, done: "", fields: [{ name: "email", label: "Email", type: "email", required: true, max: 120, autocomplete: "username" }, { name: "password", label: "Password", type: "password", required: true, max: 200, autocomplete: "current-password" }],
        onsubmit: async v => { enter(await api("/login", "POST", v)); } }), h("p", { className: "help" }, "New here, or forgot your password? ", h("a", { href: "/account" }, "Open your GradePath account"), ", then come back to this page.")];
    $("sb-gate-body").replaceChildren(...body);
  }
  function enter(session) {
    if (!session.account) { gate(session); return; }
    $("sb-gate-body").replaceChildren(); $("sb-gate").hidden = true; $("sb-app").hidden = false;
    $("sb-who").textContent = session.account.name || session.account.email;
    announce(session);
  }
  async function start() {
    let session; try { session = await api("/status"); } catch { session = { online: false, account: null }; }
    enter(session);
  }
  $("sb-out").addEventListener("click", async () => { try { await api("/logout", "POST", {}); } catch { /* the page is reloaded either way and shows what is true */ } location.replace("/school"); });

  const theme = $("sb-theme"), dark = () => document.documentElement.dataset.theme === "dark", label = () => { theme.textContent = dark() ? "Light theme" : "Dark theme"; };
  theme.addEventListener("click", () => { document.documentElement.dataset.theme = dark() ? "light" : "dark"; try { localStorage.setItem("gradepath-theme", document.documentElement.dataset.theme); } catch { /* storage is off */ } label(); });
  label(); start();
})();
