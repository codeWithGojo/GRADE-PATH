/* Apply the saved appearance before the first paint. Settings changes it through window.GradePathTheme. */
(function () {
  const root = document.documentElement, KEY = "gradepath-theme", CHOICES = ["light", "dark", "system"], device = window.matchMedia("(prefers-color-scheme: dark)");
  let choice = "light";
  const paint = () => { root.dataset.theme = choice === "system" ? (device.matches ? "dark" : "light") : choice; };
  try { const saved = localStorage.getItem(KEY); if (CHOICES.includes(saved)) choice = saved; } catch { /* private mode */ }
  paint();
  device.addEventListener?.("change", () => { if (choice === "system") { paint(); window.dispatchEvent(new Event("gradepath-theme")); } });
  window.GradePathTheme = {
    get: () => choice,
    /* Returns false when the browser won't keep the choice. */
    set(next) {
      if (!CHOICES.includes(next)) return true;
      choice = next; paint();
      let kept = true; try { localStorage.setItem(KEY, next); } catch { kept = false; }
      window.dispatchEvent(new Event("gradepath-theme"));
      return kept;
    }
  };
  try {
    const state = JSON.parse(localStorage.getItem("gradepath-v2") || "{}");
    root.dataset.mode = state.mode === "secondary" ? "secondary" : "university";
  } catch { root.dataset.mode = "university"; }
})();

/* The text font is the biggest file on the page. A first visit shows the device's own font and fetches Inter once the page
   works; after that it is already on the device, so it is used from the start. */
(function () {
  "use strict";
  if (!window.FontFace || !document.fonts) return;
  const KEY = "gradepath-font", local = Boolean(window.GradePathBox || window.GradePathApp); // School Box and the app hold their own copy
  const use = () => {
    const font = new FontFace("Inter", 'url("/vendor/fonts/inter.woff") format("woff")', { weight: "100 900", display: "swap" });
    document.fonts.add(font);
    font.load().then(() => { if (!local) localStorage.setItem(KEY, "1"); }).catch(() => { /* the device's own font stays */ });
  };
  let kept = local;
  try { kept = kept || localStorage.getItem(KEY) === "1"; } catch { /* private mode */ }
  if (kept) use(); else window.addEventListener("load", use);
})();
