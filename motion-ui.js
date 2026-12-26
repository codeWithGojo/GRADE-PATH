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
  const DOORS = ".home-tool, .mode-option, .lp-path, .lp-app, .lp-exam, .lp-more-card, .app-tile"; // ways in: they also grow into place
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

  /* ---------- parts of a page that arrive later, or change while you watch (School Box) ---------- */
  /* A spring, as Framer Motion has it. bounce 0 for anything that shows a value, so it never goes past the truth. */
  const spring = (bounce = .28, time = .38) => lib.spring ? { type: lib.spring, bounce, visualDuration: time } : { duration: time };
  /* The light beside the page you are on (Framer Motion's layoutId). It is one element that is moved at once, then seen to travel,
     from wherever it is now, so quick clicks never make it jump. light: position absolute, inside the menu. */
  const places = new WeakMap();
  function glide(light, target) {
    const to = target?.getClientRects().length ? target.getBoundingClientRect() : null, frame = light.parentElement.getBoundingClientRect();
    if (!to || !to.height) { light.hidden = true; places.delete(light); return; }
    const place = { top: to.top - frame.top + "px", left: to.left - frame.left + "px", width: to.width + "px", height: to.height + "px" };
    if (places.get(light) === place.top + place.height + place.width) return;
    const was = places.has(light) && on() ? light.getBoundingClientRect() : null;
    running.get(light)?.(); light.hidden = false; Object.assign(light.style, place); places.set(light, place.top + place.height + place.width);
    if (was) play([light], { transform: ["translate(" + (was.left - to.left) + "px, " + (was.top - to.top) + "px)", "none"] }, spring(.2, .32));
  }
  /* A figure that turns over to a new value. The words are right from the first moment; only the picture of them moves. */
  function roll(el, text = el.textContent, again = arguments.length < 2) {
    text = String(text);
    if (!again && el.textContent === text) return;
    el.textContent = text;
    if (!on() || !text || text.length > 12 || !el.getClientRects().length) return;
    el.replaceChildren(...[...text].map(letter => { const part = document.createElement("span"); part.className = "roll"; part.textContent = letter; return part; }));
    play(el.children, { opacity: [0, 1], transform: ["translateY(55%)", "none"] }, { ...spring(.22, .36), delay: lib.stagger(.035) })
      .then(() => { if (el.textContent === text && el.firstElementChild) el.textContent = text; });
  }
  /* Bars that fill from their start. The side they grow from is their transform-origin. */
  function grow(elements, across = true) {
    if (on() && elements.length) play(elements, { transform: [across ? "scaleX(0)" : "scaleY(0)", "none"] }, { duration: .6, delay: lib.stagger(STEP) });
  }
  /* Something new: a student who sits down, a mark that is made. */
  function pop(elements, step = STEP) {
    if (on() && elements.length) play(elements, { opacity: [0, 1], transform: ["scale(.6)", "none"] }, { ...spring(), delay: lib.stagger(step) });
  }
  /* Rows that arrive once the server has answered. */
  function rows(elements) {
    const list = on() ? seen(elements) : [];
    if (list.length) play(list, rise(8), { duration: IN, delay: lib.stagger(.025) });
  }

  window.GradePathMotion = { on, page, leave, back, group, open, close, unfold, gone, glide, roll, grow, pop, rows };
})();
