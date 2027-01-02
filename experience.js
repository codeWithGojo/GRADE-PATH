/* Interaction polish: mobile navigation and native scrolling. */
(function () {
  "use strict";
  const { byId, state, onPage, onChange } = GP;
  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const sidebar = document.querySelector(".sidebar");
  const phone = matchMedia("(max-width: 899px)");
  const profile = byId("profile-sheet");
  const entry = byId("entry-sheet");
  const panel = byId("workspace-menu");
  const profileButton = byId("menu-toggle");
  const panelAnchor = document.createComment("Profile tools");
  panel.before(panelAnchor);
  sidebar.classList.add("enhanced-nav");

  profileButton.addEventListener("click", () => {
    if (!phone.matches) return;
    going.get(profile)?.();
    profile.append(panel);
    profile.showModal();
    profileButton.setAttribute("aria-expanded", "true");
  });
  /* What is in a sheet stays there until the sheet has gone, and goes back at once if it is opened again. */
  const going = new Map();
  function whenGone(sheet, putBack) {
    const run = () => { if (going.get(sheet) !== run) return; going.delete(sheet); putBack(); }, out = window.GradePathMotion?.gone(sheet);
    going.set(sheet, run);
    if (out) out.then(run); else run();
  }
  profile.addEventListener("close", () => {
    if (profile.open) return; // opened again before this was heard
    whenGone(profile, () => panelAnchor.after(panel));
    profileButton.setAttribute("aria-expanded", "false");
  });
  for (const sheet of [profile, entry]) {
    sheet.addEventListener("click", event => {
      if (event.target === sheet || event.target.closest("[data-sheet-close]")) sheet.close();
    });
  }

  const steps = document.createElement("div");
  steps.className = "entry-steps";
  const back = GP.clickButton("Back", () => moveStep(-1));
  const next = GP.clickButton("Next", () => moveStep(1));
  const counter = GP.el("span");
  counter.setAttribute("role", "status");
  steps.append(back, counter, next);
  let activeForm;
  let anchor;
  let items;
  let position = 0;

  function refreshSteps() {
    const rows = [...items.children];
    position = Math.max(0, Math.min(position, rows.length - 1));
    rows.forEach((row, index) => { row.hidden = index !== position; });
    back.disabled = position === 0;
    next.disabled = position >= rows.length - 1;
    counter.textContent = (activeForm.id === "grade-form" ? "Course " : "Subject ") + (position + 1) + " of " + rows.length;
  }

  function moveStep(delta) {
    const current = items.children[position];
    if (delta > 0 && [...current.querySelectorAll("input,select")].some(control => !control.reportValidity())) return;
    position += delta;
    refreshSteps();
    items.children[position]?.querySelector("input")?.focus();
  }

  const observer = new MutationObserver(records => {
    if (!activeForm) return;
    const added = records.flatMap(record => [...record.addedNodes]).find(node => node.contains(document.activeElement));
    if (added) position = [...items.children].indexOf(added);
    refreshSteps();
  });

  function openEntry(id) {
    if (!phone.matches || entry.open) return;
    going.get(entry)?.();
    activeForm = byId(id);
    items = byId(id === "grade-form" ? "grade-courses" : "school-subjects");
    anchor = document.createComment("Result form");
    activeForm.before(anchor);
    entry.append(activeForm);
    items.after(steps);
    position = 0;
    refreshSteps();
    observer.observe(items, { childList: true });
    entry.showModal();
  }

  entry.addEventListener("invalid", event => {
    if (!activeForm || !items.contains(event.target)) return;
    position = [...items.children].findIndex(row => row.contains(event.target));
    refreshSteps();
  }, true);
  entry.addEventListener("close", () => {
    if (entry.open) return;
    whenGone(entry, () => {
    observer.disconnect();
    [...items.children].forEach(row => { row.hidden = false; });
    steps.remove();
    anchor.replaceWith(activeForm);
    activeForm = null;
    });
  });
  document.addEventListener("click", event => {
    const trigger = event.target.closest("[data-entry]");
    if (!phone.matches || !trigger?.dataset.entry) return;
    event.preventDefault();
    const id = trigger.dataset.entry;
    if (trigger.hash && GP.page() !== trigger.hash.slice(1)) {
      GP.go(trigger.hash.slice(1));
      window.addEventListener("gradepath-navigate", () => openEntry(id), { once: true });
    } else openEntry(id);
  });
  window.addEventListener("gradepath-edit-results", event => openEntry(event.detail));
  phone.addEventListener("change", () => {
    if (profile.open) profile.close();
    if (entry.open) entry.close();
  });

  let swipe;
  document.addEventListener("touchstart", event => {
    swipe = null;
    if (!phone.matches || event.touches.length !== 1 || profile.open || entry.open ||
      event.target.closest("input,textarea,select,button,a,iframe")) return;
    const point = event.touches[0];
    if (point.clientX < 24 || point.clientX > innerWidth - 24) return;
    swipe = { x: point.clientX, y: point.clientY, target: event.target };
  }, { passive: true });
  document.addEventListener("touchcancel", () => { swipe = null; });
  document.addEventListener("touchend", event => {
    const start = swipe;
    swipe = null;
    if (!start) return;
    const point = event.changedTouches[0];
    const delta = point.clientX - start.x;
    if (Math.abs(delta) < 75 || Math.abs(delta) < 2 * Math.abs(point.clientY - start.y)) return;
    const task = start.target.closest("#tasks .row");
    if (task) {
      const check = task.querySelector('input[type="checkbox"]');
      if (delta > 0 && check && !check.checked) check.click();
      return;
    }
    const links = [...document.querySelectorAll(".phone-dock a:not([hidden])")];
    const active = links.findIndex(link => link.hasAttribute("aria-current"));
    if (active >= 0) {
      const nextTab = links[active + (delta < 0 ? 1 : -1)];
      if (nextTab) GP.go(nextTab.hash.slice(1));
    }
  }, { passive: true });

  const icons = {
    courses: '<path d="M4 5h16v14H4zM4 9h16M9 9v10"/>',
    overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    projects: '<path d="M3 7h7l2 2h9v11H3zM3 7V4h7l2 3h7v2"/>',
    grades: '<path d="M4 20V4m0 16h17M8 16v-5m5 5V7m5 9V3"/>',
    school: '<path d="M5 3h11l3 3v15H5zM8 8h5m-5 5h8m-8 4h8"/>',
    exams: '<path d="M8 4H5v17h14V4h-3M8 2h8v5H8zM8 12h8m-8 4h5"/>',
    study: '<path d="M3 4h5q4 0 4 3v14q0-3-4-3H3zM21 4h-5q-4 0-4 3v14q0-3 4-3h5z"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v5m10-5v5M3 10h18m-13 4h3m2 3h3"/>',
    practice: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    coding: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>',
    tutor: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z"/>',
    account: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    history: '<path d="M3 20c3-1 4-5 7-7s5-2 6-6 3-4 5-4"/><path d="M10 13c1 2 3 3 3 7"/><circle cx="16" cy="7" r="1.6"/>',
    cbt: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8m-4-4v4M8 10l2.5 2.5L16 8"/>',
    waec: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12l2 2 4-4M9 18h6"/>',
    library: '<path d="M4 4h4v16H4zM8 4h4v16H8zM13 5l4-1 4 15-4 1z"/>',
    myschool: '<path d="m3 9 9-5 9 5-9 5zM7 11.5V17c3 2.5 7 2.5 10 0v-5.5M21 9v6"/>',
    parents: '<circle cx="8" cy="8" r="3.5"/><circle cx="17" cy="11" r="2.5"/><path d="M2 20v-1a6 6 0 0 1 12 0v1m2-4.5a4.5 4.5 0 0 1 6 4.5"/>',
    schools: '<path d="M3 21h18M5 21V9l7-5 7 5v12M10 21v-5h4v5M9 11h.01M15 11h.01"/>',
    centres: '<rect x="3" y="4" width="8" height="6" rx="1"/><rect x="13" y="4" width="8" height="6" rx="1"/><rect x="3" y="14" width="8" height="6" rx="1"/><rect x="13" y="14" width="8" height="6" rx="1"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 20h16"/>',
    formulas: '<path d="M14 4h-2.5a2 2 0 0 0-2 1.7L7.5 19a2 2 0 0 1-2 1.7H4M7 10h7M15 13l5 6m0-6-5 6"/>',
    topics: '<path d="M6 4h9l4 4v12H6zM15 4v4h4M9 12h7M9 16h5"/>',
    roadmap: '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="19" r="2"/><path d="M8 5h7a4 4 0 0 1 0 7H9a4 4 0 0 0 0 7h7"/>',
    past: '<path d="M5 4h14v16H5zM9 8h6M9 12h3"/><path d="M12 16l2 2 4-5"/>',
    solver: '<path d="M5 7h6M8 4v6M14 7h5M5.500 14.500l5 5M10.500 14.500l-5 5M14 15.500h5M14 18.500h5"/>',
    illustrations: '<circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="9" ry="4"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(90 12 12)"/>',
    diagrams: '<rect x="8" y="3" width="8" height="5" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/><rect x="14" y="16" width="7" height="5" rx="1"/><path d="M12 8v4M6.500 16v-4h11v4"/>',
    saved: '<path d="M7 4h10v16l-5-4-5 4z"/>',
  };
  document.querySelectorAll(".nav a, .phone-dock a").forEach(anchor => {
    const shape = icons[anchor.hash.slice(1)]; if (!shape) return;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round"); svg.setAttribute("aria-hidden", "true"); svg.classList.add("nav-icon"); svg.innerHTML = shape; anchor.prepend(svg);
  });
  // Line icons reused from TerraScope's SiteHeader and ArrowUpRight components.
  const repoIcons = {
    menu: "M4 6h16M4 12h16M4 18h16",
    close: "M6 6l12 12M18 6 6 18",
    arrow: "M6 18 18 6M6 6h12v12"
  };
  document.querySelectorAll("[data-repo-icon]").forEach(control => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const path = document.createElementNS(svg.namespaceURI, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.7");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("repo-icon");
    path.setAttribute("d", repoIcons[control.dataset.repoIcon]);
    svg.append(path);
    control.prepend(svg);
  });
  window.addEventListener("gradepath-mode", () => {
    byId("quiz-exam").value = state.mode === "secondary" ? state.selectedExam : "";
    byId("quiz-exam").dispatchEvent(new Event("change"));
  });
  // Select the relevant question bank on a fresh visit as well as mode changes.
  byId("quiz-exam").value = state.mode === "secondary" ? state.selectedExam : "";
  byId("quiz-exam").dispatchEvent(new Event("change"));
  const progress = document.querySelector(".scroll-progress");
  let pending = false, lastY = 0;
  function scrollState() {
    pending = false;
    const available = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.transform = `scaleX(${available > 0 ? Math.min(1, Math.max(0, window.scrollY / available)) : 0})`;
    /* Shown only while going back up, so it never covers what someone is reading. */
    const y = window.scrollY, back = byId("back-to-top");
    if (y < 500 || y > lastY + 4) { if (document.activeElement !== back) back.hidden = true; } else if (y < lastY - 4) back.hidden = false;
    lastY = y;
  }
  window.addEventListener("scroll", () => { if (!pending) { pending = true; requestAnimationFrame(scrollState); } }, { passive: true });
  window.addEventListener("resize", scrollState);
  byId("back-to-top").addEventListener("click", () => { window.scrollTo({ top: 0, behavior: reduceMotion.matches ? "instant" : "smooth" }); (byId("landing").hidden ? byId(GP.page()).querySelector("h1") : byId("landing-heading")).focus({ preventScroll: true }); });
  onPage(() => {
    if (profile.open) profile.close();
    if (entry.open) entry.close();
    requestAnimationFrame(scrollState);
  });
  document.querySelectorAll(".nav a").forEach(link => link.addEventListener("click", () => {
    if (profile.open) profile.close();
  }));
  onChange(() => requestAnimationFrame(scrollState));
  // Content is never hidden while waiting for JavaScript or an observer callback.
  if ("IntersectionObserver" in window && window.GradePathMotion) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        window.GradePathMotion.group([entry.target]);
        observer.unobserve(entry.target);
      }
    }, { threshold: .08 });
    document.querySelectorAll("#overview > .split").forEach(element => observer.observe(element));
  }
})();
