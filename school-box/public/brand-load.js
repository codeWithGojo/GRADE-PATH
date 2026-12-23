/* Exam and staff pages: shows the school's own logo and colour when its plan covers it. GradePath's stay if not. */
(function () {
  "use strict";
  const KEY = "box-brand";
  let shown = "";
  const show = brand => { const text = JSON.stringify(brand); if (!brand || text === shown) return; shown = text; window.GradePathBrand.apply(brand); document.title = brand.name + " · " + document.title.replace(/^School Box Exam Server · /, ""); };
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage blocked */ }
  show(saved); // straight away, so the logo doesn't change while the page loads
  fetch("/api/brand").then(response => response.ok ? response.json() : Promise.reject()).then(({ brand }) => {
    try { if (brand) localStorage.setItem(KEY, JSON.stringify(brand)); else localStorage.removeItem(KEY); } catch { /* full */ }
    if (saved && !brand) location.reload(); else if (!shown) show(brand); else if (brand && JSON.stringify(brand) !== shown) location.reload();
  }).catch(() => {});
})();
