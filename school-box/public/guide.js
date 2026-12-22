/* The lesson video ships inside the app. If this copy doesn't have it, the page simply leaves it out. */
(function () {
  "use strict";
  const video = document.getElementById("lesson-video"), show = () => { document.getElementById("lesson").hidden = false; };
  if (video.readyState >= 1) show(); else video.addEventListener("loadedmetadata", show);
})();
