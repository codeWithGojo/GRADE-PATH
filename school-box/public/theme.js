/* Theme for every School Box screen: light, dark or follow the system.
   Loaded without "defer" in <head>, so the right colours are set before the first paint. */
(function () {
  "use strict";
  const KEY = "box-theme", CHOICES = ["light", "dark", "system"];
  const root = document.documentElement;
  const osDark = window.matchMedia("(prefers-color-scheme: dark)");
  const read = () => {
    try {
      const saved = localStorage.getItem(KEY);
      if (CHOICES.includes(saved)) return saved;
    } catch { /* storage blocked: follow the system */ }
    /* The desktop app opens the staff page with its own theme, used until someone chooses here. */
    const hint = new URLSearchParams(location.search).get("theme");
    return CHOICES.includes(hint) ? hint : "system";
  };
  let choice = read();

  function apply() {
    const dark = choice === "dark" || (choice === "system" && osDark.matches);
    root.classList.add("theme-switching"); // no colour fades across the whole page
    root.dataset.theme = dark ? "dark" : "light";
    root.dataset.themeChoice = choice;
    for (const input of document.querySelectorAll("[data-theme-switch] input")) input.checked = input.value === choice;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
    window.dispatchEvent(new CustomEvent("box-theme", { detail: { choice, dark } }));
  }

  function set(next) {
    if (!CHOICES.includes(next)) return;
    choice = next;
    try { localStorage.setItem(KEY, next); } catch { /* kept for this page only */ }
    apply();
  }

  const icons = {
    light: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
    dark: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>',
    system: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/>'
  };
  const names = { light: "Light", dark: "Dark", system: "Same as this device" };

  /* Real radio buttons: arrow keys, focus and the current choice work with every screen reader. */
  function build(host, index) {
    host.setAttribute("role", "radiogroup");
    host.setAttribute("aria-label", "Theme");
    host.classList.add("theme-switch");
    host.innerHTML = CHOICES.map(value => '<label title="' + names[value] + '"><input type="radio" name="theme-' + index + '" value="' + value + '"' + (value === choice ? " checked" : "") +
      '><svg viewBox="0 0 24 24" aria-hidden="true">' + icons[value] + '</svg><span class="' + (host.hasAttribute("data-labels") ? "" : "sr-only") + '">' + names[value] + "</span></label>").join("");
    host.addEventListener("change", event => set(event.target.value));
  }

  osDark.addEventListener("change", () => { if (choice === "system") apply(); });
  window.addEventListener("storage", event => { if (event.key === KEY) { choice = read(); apply(); } });
  document.addEventListener("DOMContentLoaded", () => document.querySelectorAll("[data-theme-switch]").forEach(build));
  window.BoxTheme = { get: () => choice, set };
  apply();
})();
