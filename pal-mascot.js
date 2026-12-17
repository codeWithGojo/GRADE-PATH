/* Study Pal mascot: blinks, follows the pointer, reacts to what you are doing.
   Moods: idle → listening (typing) → thinking (waiting for an answer) → happy (answer ready) / sad (error).
   It reads the tutor's existing status line, so the tutor code needs no changes. */
(function () {
  "use strict";
  const mascot = document.getElementById("pal-mascot");
  if (!mascot) return;
  const orb = document.getElementById("pal-orb");
  const bubble = document.getElementById("pal-bubble");
  const question = document.getElementById("tutor-question");
  const statusLine = document.getElementById("tutor-status");
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  const TIPS = [
    "Hi! Ask me to explain a topic, plan your revision or quiz you.",
    "Tip: explain a topic out loud in your own words. Gaps show up fast.",
    "Tip: short daily sessions beat one long night before the exam.",
    "Tip: redo the questions you got wrong after two days, then a week.",
    "Tip: for maths, write every step. Method marks add up.",
    "Tip: past mistakes are the best revision list you have.",
    "Tip: sleep is when memory sticks. Don't skip it before an exam."
  ];
  let tipIndex = 0, moodTimer = 0, bubbleTimer = 0;

  function setMood(mood, holdMs = 0) {
    clearTimeout(moodTimer);
    mascot.dataset.mood = mood;
    if (holdMs) moodTimer = setTimeout(() => setMood(document.activeElement === question ? "listening" : "idle"), holdMs);
  }

  function say(text, ms = 4500) {
    clearTimeout(bubbleTimer);
    bubble.textContent = text;
    bubble.hidden = false;
    bubbleTimer = setTimeout(() => { bubble.hidden = true; }, ms);
  }

  /* Eyes follow the pointer, limited to a few pixels so they stay inside the visor. */
  function look(x, y) {
    if (still.matches) return;
    const box = orb.getBoundingClientRect();
    const dx = x - (box.left + box.width / 2), dy = y - (box.top + box.height / 2);
    const distance = Math.hypot(dx, dy) || 1;
    const reach = Math.min(1, distance / 260);
    mascot.style.setProperty("--look-x", (dx / distance * 6 * reach).toFixed(1) + "px");
    mascot.style.setProperty("--look-y", (dy / distance * 4 * reach).toFixed(1) + "px");
  }
  window.addEventListener("pointermove", event => look(event.clientX, event.clientY), { passive: true });

  /* Blink every few seconds, sometimes twice. */
  function blink() {
    if (!still.matches && !document.hidden && mascot.dataset.mood !== "happy") {
      mascot.classList.add("is-blinking");
      setTimeout(() => mascot.classList.remove("is-blinking"), 130);
      if (Math.random() < .25) setTimeout(() => { mascot.classList.add("is-blinking"); setTimeout(() => mascot.classList.remove("is-blinking"), 120); }, 260);
    }
    setTimeout(blink, 2600 + Math.random() * 3200);
  }
  setTimeout(blink, 1800);

  orb.addEventListener("click", () => {
    mascot.classList.remove("is-wiggling");
    void mascot.offsetWidth;
    mascot.classList.add("is-wiggling");
    setTimeout(() => mascot.classList.remove("is-wiggling"), 560);
    say(TIPS[tipIndex++ % TIPS.length]);
  });

  if (question) {
    question.addEventListener("focus", () => { if (mascot.dataset.mood === "idle") setMood("listening"); });
    question.addEventListener("input", () => {
      if (!["thinking"].includes(mascot.dataset.mood)) setMood("listening");
      const box = question.getBoundingClientRect();
      look(box.left + Math.min(box.width - 20, 40 + question.value.length * 6), box.top + box.height / 2);
    });
    question.addEventListener("blur", () => { if (mascot.dataset.mood === "listening") setMood("idle"); });
  }

  /* React to the tutor's status line: "Preparing…" → thinking; success → happy; error → sad. */
  if (statusLine) {
    new MutationObserver(() => {
      const text = statusLine.textContent || "";
      const tone = statusLine.dataset.tone;
      if (/preparing|thinking|working/i.test(text)) setMood("thinking");
      else if (tone === "success") { setMood("happy", 2600); say("Done! Read it through, then try a question on it.", 3500); }
      else if (tone === "error") { setMood("sad", 3200); }
    }).observe(statusLine, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["data-tone"] });
  }

  window.GradePathPal = { setMood, say };
})();
