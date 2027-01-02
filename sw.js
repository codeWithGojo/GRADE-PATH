/* Cache only public study tools. Account and provider responses always use the network. */
const cacheName = "gradepath-shell-__BUILD__";
const assets = ["/","/index.html","/tokens.css","/styles.css","/feedback.css","/surfaces.css","/learn.css","/landing.css",
  "/errors.js","/motion-lib.js","/motion-ui.js","/routes.js","/core.js","/retention.js","/quota.js","/catalog.js","/bank.js","/bank-jamb.js","/bank-content.js","/bank-challenge.js","/adaptive.js","/qbank.js","/frequency.js","/cbt.js","/cbt-ui.js","/library-ui.js","/practice-centre-core.js","/practice-centre-ui.js","/practice.css","/waec-core.js","/waec-calc.js","/waec-generate.js","/waec-ui.js","/waec.css","/notes-ui.js","/notes.css","/study-tools.css","/schools.js","/schools-ui.js","/platform-ui.js","/parents-ui.js","/workspace-kit.js","/study-kit.js","/school-brand.js","/school-parts.js","/support-ui.js","/university-ui.js","/programmes-ui.js","/documents-ui.js","/finder.js","/search-core.js","/plans-ui.js","/exam-screen.js","/student-ui.js","/centre-ui.js","/cbt.css","/learn-core.js","/learn-content.js","/history-study.js","/history-extra.js","/history-peoples.js","/history-modern.js","/history-diagrams.js","/formulas-more.js","/languages-content.js","/learn.js","/course-catalogue.js","/roadmap-ui.js","/solver-core.js","/solver-ui.js","/diagram-core.js","/diagrams-ui.js","/illustrations.js","/illustrations-ui.js","/past-core.js","/past-ui.js","/landing.js","/app.js","/grades.js",
  "/school.js","/study.js","/exams.js","/online.js","/ai-lab.js","/ai-lab-ui.js","/project-ideas.js","/projects.js","/experience.js",
  "/surfaces.js","/settings-ui.js","/pal-mascot.js","/appearance.js","/account-lifecycle-ui.js","/favicon.svg","/favicon.ico","/site.webmanifest","/brand/icon-192.png","/brand/apple-touch-icon.png",
  "/vendor/fonts/fraunces.woff2","/vendor/fonts/fraunces-italic.woff2","/vendor/fonts/inter.woff","/vendor/pdf.min.mjs","/vendor/pdf.worker.min.mjs"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("gradepath-shell-") && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
/* Page addresses (/nigerian-history, /formulas …) are all the same app: offline, serve the cached shell. */
const pagePaths = ["/workspace","/my-courses","/cgpa-calculator","/school-results","/exam-prep","/final-year-projects","/study-room","/study-calendar","/jamb-cbt","/waec-practice","/question-library","/practice","/ai-testing-lab","/study-pal","/study-notes","/course-roadmap","/past-questions","/problem-solver","/diagrams","/illustrations","/saved","/nigerian-history","/formulas","/for-schools","/download","/parents","/my-school","/apply","/cbt-centres","/exam-hall","/account"];
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.mode === "navigate" && url.origin === self.location.origin && pagePaths.includes(url.pathname.replace(/\/$/, ""))) {
    event.respondWith(fetch(event.request).catch(async () => (await (await caches.open(cacheName)).match("/index.html")) || Response.error()));
    return;
  }
  /* Subject question packs and study notes: newest copy when online, the last downloaded copy when offline. */
  if (event.request.method === "GET" && url.origin === self.location.origin && (/^\/(qbank|notes|waec)\/[a-z0-9-]+\.json$/.test(url.pathname) || url.pathname === "/api/waec/bank")) {
    event.respondWith((async () => {
      const cache = await caches.open("gradepath-qbank");
      try {
        const fresh = await fetch(event.request);
        if (fresh.ok) await cache.put(url.pathname + url.search, fresh.clone());
        return fresh;
      } catch { return (await cache.match(url.pathname + url.search)) || Response.error(); }
    })());
    return;
  }
  if (event.request.method !== "GET" || url.origin !== self.location.origin || !assets.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cached = await (await caches.open(cacheName)).match(url.pathname);
    return cached || fetch(event.request);
  })());
});
