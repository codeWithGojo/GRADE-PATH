/* Apply the saved appearance before the first paint. */
(function () {
  try {
    const saved = localStorage.getItem("gradepath-theme");
    document.documentElement.dataset.theme = saved === "dark" ? "dark" : "light";
    const state = JSON.parse(localStorage.getItem("gradepath-v2") || "{}");
    document.documentElement.dataset.mode = state.mode === "secondary" ? "secondary" : "university";
  } catch { document.documentElement.dataset.theme = "light"; }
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
