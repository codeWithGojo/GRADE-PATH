/* Landing page behaviour: header, in-page navigation, reveals, magnetic CTAs, the live GPA
   and the honest Study Pal status. */
(function () {
  "use strict";
  const { byId } = GP;
  const landing = byId("landing");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");

  /* ---- Mode entry points and account creation ---- */
  document.addEventListener("click", event => {
    const enter = event.target.closest("[data-enter]");
    if (enter) GP.setMode(enter.dataset.enter);
    const exam = event.target.closest("[data-open-exam]");
    if (exam) document.querySelector('button[data-exam="' + exam.dataset.openExam + '"]')?.click();
    if (event.target.closest("[data-create-account]")) window.dispatchEvent(new Event("gradepath-create"));
  }, true); // before the page changes, so choosing a mode here isn't announced as a surprise

  /* ---- Header: scrolled state, in-page links, mobile menu ---- */
  const header = byId("lp-header");
  const links = byId("lp-links");
  const menu = byId("lp-menu");
  const drop = byId("lp-drop");
  const Motion = window.GradePathMotion;
  let menuOpen = false;
  function setMenu(open) {
    drop.open = false;
    if (open) { links.classList.add("is-open"); if (!menuOpen) Motion?.open(links); }
    else { const out = menuOpen && Motion?.close(links), shut = () => { if (!menuOpen) links.classList.remove("is-open"); }; menuOpen = false; if (out) out.then(shut); else shut(); }
    menuOpen = open;
    menu.setAttribute("aria-expanded", String(open));
    menu.querySelector(".lp-menu-label").textContent = open ? "Close" : "Menu";
  }
  menu.addEventListener("click", () => setMenu(!menuOpen));
  document.addEventListener("click", event => { if (drop.open && !drop.contains(event.target)) drop.open = false; });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && drop.open) { drop.open = false; drop.querySelector("summary").focus(); return; }
    if (event.key === "Escape" && menuOpen) { setMenu(false); menu.focus(); }
  });
  function scrollToId(id) {
    const target = byId(id);
    if (!target) return;
    const top = target.getBoundingClientRect().top + window.scrollY - (id === "lp-hero" ? 200 : header.offsetHeight - 1);
    window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion.matches ? "auto" : "smooth" });
    const heading = target.querySelector("h1, h2");
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  }
  landing.addEventListener("click", event => {
    const link = event.target.closest("[data-lp-scroll], [data-lp-top]");
    if (!link) return;
    event.preventDefault();
    setMenu(false);
    if (link.hasAttribute("data-lp-top")) { window.scrollTo({ top: 0, behavior: reduceMotion.matches ? "auto" : "smooth" }); return; }
    scrollToId(link.dataset.lpScroll);
  });
  // On the landing page, "Skip to content" should land on the landing content, not open the workspace.
  document.querySelector(".skip").addEventListener("click", event => {
    if (landing.hidden) return;
    event.preventDefault();
    byId("landing-heading").focus();
  });
  let pending = false;
  function onScroll() {
    pending = false;
    header.classList.toggle("is-scrolled", window.scrollY > 12);
  }
  window.addEventListener("scroll", () => { if (!pending && !landing.hidden) { pending = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  /* ---- Reveal on scroll and current-section highlighting ---- */
  if ("IntersectionObserver" in window) {
    if (Motion?.on()) document.documentElement.classList.add("js-motion");
    const reveal = new IntersectionObserver(entries => {
      const now = entries.filter(entry => entry.isIntersecting).map(entry => entry.target);
      for (const element of now) { element.classList.add("is-in"); reveal.unobserve(element); }
      Motion?.group(now.flatMap(element => element.matches(".lp-exam-grid, .lp-more-grid") ? [...element.children] : [element])); // a grid's cards come one by one
    }, { threshold: .12, rootMargin: "0px 0px -6% 0px" });
    landing.querySelectorAll("[data-reveal]").forEach(element => reveal.observe(element));
    const linkFor = Object.fromEntries([...links.querySelectorAll("[data-lp-scroll]")].map(link => [link.dataset.lpScroll, link]));
    const spy = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        for (const link of Object.values(linkFor)) link.removeAttribute("aria-current");
        linkFor[entry.target.id]?.setAttribute("aria-current", "true");
      }
    }, { rootMargin: "-45% 0px -50% 0px" });
    landing.querySelectorAll(".lp-section[id]").forEach(section => spy.observe(section));
  }

  /* ---- Magnetic CTAs: spring with stiffness 500, damping 40 (mass 1) ---- */
  function magnetic(element) {
    let x = 0, y = 0, vx = 0, vy = 0, tx = 0, ty = 0, frame = 0, last = 0;
    const k = 500, c = 40;
    function step(now) {
      const dt = Math.min(.032, (now - (last || now)) / 1000 || 1 / 60);
      last = now;
      for (let i = 0; i < 4; i++) {
        const h = dt / 4;
        vx += (-k * (x - tx) - c * vx) * h; vy += (-k * (y - ty) - c * vy) * h;
        x += vx * h; y += vy * h;
      }
      element.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
      if (Math.abs(x - tx) + Math.abs(y - ty) + Math.abs(vx) + Math.abs(vy) > .05) frame = requestAnimationFrame(step);
      else { frame = 0; last = 0; if (!tx && !ty) element.style.transform = ""; }
    }
    const kick = () => { if (!frame) frame = requestAnimationFrame(step); };
    element.addEventListener("pointermove", event => {
      if (!finePointer.matches || reduceMotion.matches) return;
      const box = element.getBoundingClientRect();
      tx = (event.clientX - box.left - box.width / 2) * .28;
      ty = (event.clientY - box.top - box.height / 2) * .38;
      kick();
    });
    element.addEventListener("pointerleave", () => { tx = 0; ty = 0; kick(); });
  }
  document.querySelectorAll("[data-magnetic]").forEach(magnetic);

  /* ---- Sticky mobile CTA appears once the hero button has scrolled away ---- */
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => document.body.classList.toggle("lp-cta-gone", !entry.isIntersecting && entry.boundingClientRect.top < 0))
      .observe(landing.querySelector(".lp-hero .lp-cta"));
  } else document.body.classList.add("lp-cta-gone");

  /* ---- Mini GPA calculator: three courses, live result ---- */
  const miniRows = byId("lp-mini-rows");
  const sample = [["MTH 101", "A", 3], ["CHM 101", "B", 3], ["GST 111", "A", 2]];
  miniRows.replaceChildren(...sample.map(([code, grade, units], index) => {
    const line = document.createElement("div");
    line.className = "lp-mini-row";
    line.innerHTML = `<span class="lp-mini-code">${code}</span>` +
      `<label><span class="sr-only">Grade for course ${index + 1}</span><select data-mini="grade">${["A", "B", "C", "D", "E", "F"].map(letter => `<option${letter === grade ? " selected" : ""}>${letter}</option>`).join("")}</select></label>` +
      `<label><span class="sr-only">Units for course ${index + 1}</span><input data-mini="units" type="number" inputmode="numeric" min="1" max="12" value="${units}"></label><span class="lp-mini-unit" aria-hidden="true">units</span>`;
    return line;
  }));
  function updateMini() {
    const rows = [...miniRows.children].map(line => ({ grade: line.querySelector('[data-mini="grade"]').value, units: line.querySelector('[data-mini="units"]').value }));
    const scale = Number(byId("lp-mini-scale").value);
    const { gpa } = GradePathCore.miniGpa(rows, scale);
    byId("lp-mini-result").textContent = gpa === null ? "–" : gpa.toFixed(2) + " / " + scale + ".0";
  }
  byId("lp-mini-gpa").addEventListener("input", updateMini);
  byId("lp-mini-gpa").addEventListener("submit", event => event.preventDefault());
  updateMini();

  /* ---- Study Pal availability: read the real service status, never assume ---- */
  const palStatus = byId("lp-pal-status"), palText = byId("lp-pal-status-text");
  if (location.protocol === "file:") {
    palStatus.dataset.state = "off";
    palText.textContent = "Study Pal needs the GradePath server. It isn't available when the page is opened as a file.";
  } else {
    fetch("/api/status", { headers: { accept: "application/json" } }).then(response => response.ok ? response.json() : Promise.reject())
      .then(data => {
        const on = Boolean(data.online && data.aiConfigured);
        palStatus.dataset.state = on ? "on" : "off";
        palText.textContent = on ? "Study Pal is switched on for this site. Sign in to use it." : "Not available on this site. Everything else works without it.";
      })
      .catch(() => { palStatus.dataset.state = "off"; palText.textContent = "Couldn't check Study Pal right now. The rest of GradePath works without it."; });
  }
})();
