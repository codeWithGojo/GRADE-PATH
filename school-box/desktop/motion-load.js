/* Motion for the control panel. In the installed app the shared files are in shared/; run from the repo they are at its top.
   Without them the panel works the same and simply doesn't move. */
(async function () {
  "use strict";
  const load = src => new Promise((done, fail) => document.head.append(Object.assign(document.createElement("script"), { src, onload: done, onerror: fail })));
  for (const folder of ["../shared/", "../../"]) try { await load(folder + "motion-lib.js"); await load(folder + "motion-ui.js"); break; } catch { /* try the next */ }
  dispatchEvent(new Event("motion-ready"));
})();
