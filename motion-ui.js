/* How GradePath moves, in one place: pages, cards, menus and messages, on Motion (motion-lib.js, the plain JavaScript edition of Framer Motion).
   Rules: only opacity, transform and clip-path change, so nothing on the page is pushed about. The page is always switched first and animated
   after, so no code waits for an animation. With "reduce motion" on, or without Motion, every call does nothing and the page is simply there.
   Hover, press and dialogs are in feedback.css, with the same times. */
(function () {
  "use strict";
  const lib = window.MotionLib, calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const EASE = [.22, 1, .36, 1], OUT = .14, IN = .26, ITEM = .32, STEP = .04, MOST = 12;
  const PARTS = ["opacity", "transform", "clip-path"], running = new WeakMap(), leaving = new Map();
  const on = () => Boolean(lib && !calm.matches && !document.hidden && Element.prototype.animate);
  const rise = y => ({ opacity: [0, 1], transform: ["translateY(" + y + "px)", "none"] });

  /* Plays, then takes its own marks off the elements. Starting another on the same element ends the first cleanly. Always settles. */
  function play(elements, frames, options) {
    const list = [...elements];
    for (const el of list) running.get(el)?.();
    const free = list.filter(el => !el.style.opacity && !el.style.transform && !el.style.clipPath); // something else is placing it
    if (!free.length) return Promise.resolve();
    return new Promise(done => {
      let motion, over = false;
      const end = () => {
        if (over) return; over = true; clearTimeout(timer);
        try { motion?.cancel(); } catch { /* already gone */ }
        for (const el of free) { PARTS.forEach(part => el.style.removeProperty(part)); running.delete(el); }
        done();
      };
      const timer = setTimeout(end, 1500); // never left half shown
      for (const el of free) running.set(el, end);
      try { motion = lib.animate(free, frames, { ease: EASE, ...options }); motion.finished.then(end, end); } catch { end(); }
    });
  }

  /* ---------- groups: one after another, only what is on the screen ---------- */
  const CARDS = ".card, .home-summary, .home-streak, .ws-stats > div, .ws-box";
  const DOORS = ".home-tool, .mode-option, .lp-path, .lp-app, .lp-exam, .lp-more-card"; // ways in: they also grow into place
  function seen(elements) {
    const high = window.innerHeight, kept = [];
    for (const el of elements) {
      if (kept.length >= MOST) break;
      if (kept.some(other => other.contains(el))) continue;
      const at = el.getBoundingClientRect();
      if (at.width && at.top < high && at.bottom > 0) kept.push(el);
    }
    return kept;
  }
  function group(elements, wait = 0) {
    if (!on()) return;
    const list = seen(elements), doors = list.filter(el => el.matches(DOORS)), cards = list.filter(el => !doors.includes(el));
    if (cards.length) play(cards, rise(12), { duration: ITEM, delay: lib.stagger(STEP, { startDelay: wait }) });
    if (doors.length) play(doors, { opacity: [0, 1], transform: ["scale(.96)", "none"] }, { duration: ITEM, delay: lib.stagger(STEP, { startDelay: wait + cards.length * STEP }) });
  }

  /* ---------- pages ---------- */
  function page(el) {
    if (!el || !on()) return;
    play([el], rise(8), { duration: IN });
    group(el.querySelectorAll(CARDS + ", " + DOORS), STEP);
  }
  /* The page being left. Call it before the switch, and what it returns after: the old page, already hidden for all code, fades where it was. */
  function leave(el) {
    if (!el || !on() || el.hidden) return () => {};
    for (const end of [...leaving.values()]) end();
    const at = el.getBoundingClientRect();
    return () => {
      if (!el.hidden) return;
      const place = { left: at.left + "px", top: at.top + "px", width: at.width + "px" };
      Object.assign(el.style, place); el.inert = true; el.classList.add("is-leaving");
      const end = () => { leaving.delete(el); running.get(el)?.(); el.classList.remove("is-leaving"); el.inert = false; for (const name of Object.keys(place)) el.style.removeProperty(name); };
      leaving.set(el, end);
      play([el], { opacity: [1, 0], transform: ["none", "translateY(-6px)"] }, { duration: OUT }).then(() => { if (leaving.get(el) === end) end(); });
    };
  }
  /* A page that comes back while it is still fading. */
  const back = el => leaving.get(el)?.();

  /* ---------- menus and messages: in, and out before they are taken away ---------- */
  function open(el, from = -8) { if (el && on()) play([el], rise(from), { duration: IN }); }
  /* → a promise when there is something to wait for, or null: take it away now. */
  function close(el, to = -8) {
    if (!el || !on() || !el.getClientRects().length) return null;
    return play([el], { opacity: [1, 0], transform: ["none", "translateY(" + to + "px)"] }, { duration: OUT });
  }
  /* A bar at the top that opens into a whole screen, and folds back. bar: its height when shut. */
  function unfold(el, bar, shut = false) {
    if (!el || !on()) return null;
    const small = "inset(0px 0px " + Math.max(0, el.getBoundingClientRect().height - bar) + "px 0px)", full = "inset(0px 0px 0px 0px)";
    return play([el], { clipPath: shut ? [full, small] : [small, full] }, { duration: shut ? OUT + .06 : IN });
  }
  /* A closed dialog is still on its way out (feedback.css). → a promise, or null when it has gone. */
  function gone(el) {
    const left = on() ? el.getAnimations?.() || [] : [];
    return left.length ? Promise.allSettled(left.map(one => one.finished)) : null;
  }

  window.GradePathMotion = { on, page, leave, back, group, open, close, unfold, gone };
})();
