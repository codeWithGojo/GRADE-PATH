/* Settings: the window opened from the top bar on the study site, and the pieces School Box online puts on its Settings page. */
(function () {
  "use strict";
  const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };
  let made = 0;
  /* One choice out of a few, as joined buttons that are really radio buttons. */
  function choice(label, options, value, change) {
    const name = "setting-" + ++made, inputs = options.map(([key, text]) => { const input = make("input", { type: "radio", name, value: key, checked: key === value }); input.addEventListener("change", () => change(key)); return [input, make("label", {}, input, make("span", { textContent: text }))]; });
    const el = make("fieldset", { className: "ws-choose settings-choice" }, make("legend", { className: "sr-only", textContent: label }), ...inputs.map(([, node]) => node));
    return { el, show: key => { for (const [input] of inputs) input.checked = input.value === key; } };
  }
  function appearance() {
    const theme = window.GradePathTheme, line = make("p", { className: "status", role: "status" });
    const pick = choice("Appearance", [["light", "Light"], ["dark", "Dark"], ["system", "Same as this device"]], theme.get(), key => { line.textContent = theme.set(key) ? "" : "Changed for this visit only. This browser isn't keeping settings."; });
    window.addEventListener("gradepath-theme", () => pick.show(theme.get()));
    return make("div", {}, pick.el, line);
  }
  window.GradePathSettings = { appearance, choice };

  /* ---------- the study site ---------- */
  const dialog = document.getElementById("settings"), GP = window.GP;
  if (!dialog || !GP) return;
  const $ = GP.byId;
  $("settings-theme").append(appearance());
  const mode = choice("What you're studying", [["university", "University"], ["secondary", "Secondary school"]], GP.state.mode, GP.setMode);
  $("settings-mode").append(mode.el);
  window.addEventListener("gradepath-mode", () => mode.show(GP.state.mode));
  const account = session => {
    const who = session?.account;
    $("settings-account").textContent = who ? "Signed in as " + who.email + "." : session?.online === false ? "Accounts can't be reached right now. Your study tools still work." : "You don't need an account to study. Sign in to keep your work on more than one device.";
    $("settings-account-link").textContent = who ? "Open your account" : "Sign in or create an account";
  };
  account(GP.online?.session?.());
  window.addEventListener("gradepath-session", event => account(event.detail));
  let opener = null;
  const open = event => { opener = event.currentTarget; const menu = $("profile-sheet"); if (menu.open) { menu.close(); opener = $("menu-toggle"); } mode.show(GP.state.mode); dialog.showModal(); $("settings-title").focus(); };
  for (const button of document.querySelectorAll("[data-settings]")) button.addEventListener("click", open);
  dialog.addEventListener("click", event => { if (event.target === dialog || event.target.closest("[data-settings-close], a[href]")) dialog.close(); });
  dialog.addEventListener("close", () => opener?.focus({ preventScroll: true }));
})();
