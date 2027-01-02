/* JAMB-style CBT engine: session state, timer, autosave/resume, auto-submit, scoring, keyboard map, calculator.
   Pure logic with an injected clock and storage, so it runs in tests, the browser and School Box. */
(function (root) {
  "use strict";

  const STORAGE_KEY = "gradepath-cbt-v1";
  const VERSION = 1;
  /* Time away longer than this (tab closed, phone died, power cut) is not charged to the candidate,
     beyond this allowance. Keeps practice fair on unreliable power while still counting short switches. */
  const MAX_GAP_MS = 15000;
  const JAMB_MINUTES = 120;
  const SUBJECT_MARKS = 100;

  function makeId() {
    return globalThis.crypto?.randomUUID?.() ?? "cbt-" + Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  /* subjects: [{ name, questionIds: [] }] (JAMB: 4 subjects, Use of English first). */
  function createSession({ subjects, minutes = JAMB_MINUTES, now = Date.now(), mode = "jamb", label = "" } = {}) {
    if (!Array.isArray(subjects) || !subjects.length) throw new Error("Choose at least one subject.");
    if (mode === "jamb" && subjects.length !== 4) throw new Error("A JAMB mock needs exactly four subjects.");
    if (subjects.some(subject => !subject.questionIds?.length)) throw new Error("Every subject needs at least one question.");
    const names = subjects.map(subject => subject.name);
    if (new Set(names).size !== names.length) throw new Error("Choose four different subjects.");
    return {
      version: VERSION, id: makeId(), mode, label,
      subjects: subjects.map(subject => ({ name: String(subject.name), questionIds: subject.questionIds.slice() })),
      durationMs: Math.round(minutes * 60000), remainingMs: Math.round(minutes * 60000),
      lastTick: now, startedAt: now, updatedAt: now,
      current: { s: 0, i: 0 }, answers: {}, flags: {}, times: {},
      submitted: false, submittedAt: null, autoSubmitted: false
    };
  }

  const clone = session => JSON.parse(JSON.stringify(session));

  /* Charges elapsed time since the last tick (capped at MAX_GAP_MS) and auto-submits at zero. */
  /* maxGap: the browser caps gaps (a closed tab or dead phone is not charged). School Box passes Infinity and
     removes server outages itself, because there the clock only advances when a student sends a request. */
  function tick(session, now = Date.now(), maxGap = MAX_GAP_MS) {
    if (session.submitted) return session;
    const next = clone(session);
    const delta = Math.min(Math.max(0, now - session.lastTick), maxGap);
    next.remainingMs = Math.max(0, session.remainingMs - delta);
    next.lastTick = now;
    /* The time is also charged to the question on screen. Sessions saved by an older version have no times yet. */
    const id = currentId(next), spent = session.remainingMs - next.remainingMs;
    next.times = next.times && typeof next.times === "object" ? next.times : {};
    if (id && spent) next.times[id] = (next.times[id] || 0) + spent;
    if (next.remainingMs === 0) return submit(next, now, true);
    return next;
  }

  function remaining(session) {
    return session.submitted ? 0 : session.remainingMs;
  }

  function formatTime(ms) {
    const total = Math.ceil(Math.max(0, ms) / 1000);
    const h = Math.floor(total / 3600), m = Math.floor(total % 3600 / 60), s = total % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : String(m)) + ":" + String(s).padStart(2, "0");
  }

  function currentId(session) {
    return session.subjects[session.current.s]?.questionIds[session.current.i];
  }

  function answer(session, choice, now = Date.now()) {
    const ticked = tick(session, now);
    if (ticked.submitted) return ticked;
    const id = currentId(ticked);
    if (choice === null) delete ticked.answers[id];
    else ticked.answers[id] = choice;
    ticked.updatedAt = now;
    return ticked;
  }

  function toggleFlag(session, now = Date.now()) {
    const next = tick(session, now);
    if (next.submitted) return next;
    const id = currentId(next);
    if (next.flags[id]) delete next.flags[id];
    else next.flags[id] = true;
    next.updatedAt = now;
    return next;
  }

  function goTo(session, s, i, now = Date.now()) {
    const next = tick(session, now);
    if (next.submitted) return next;
    const subject = next.subjects[s];
    if (!subject || i < 0 || i >= subject.questionIds.length) return next;
    next.current = { s, i };
    next.updatedAt = now;
    return next;
  }

  /* N/P move within the subject and then on to the next/previous subject, like the real CBT. */
  function step(session, direction, now = Date.now()) {
    let { s, i } = session.current;
    i += direction;
    if (i >= session.subjects[s].questionIds.length) {
      if (s + 1 >= session.subjects.length) return tick(session, now);
      s += 1; i = 0;
    } else if (i < 0) {
      if (s === 0) return tick(session, now);
      s -= 1; i = session.subjects[s].questionIds.length - 1;
    }
    return goTo(session, s, i, now);
  }

  function submit(session, now = Date.now(), auto = false) {
    if (session.submitted) return session;
    const next = clone(session);
    next.submitted = true;
    next.submittedAt = now;
    next.autoSubmitted = auto;
    next.updatedAt = now;
    return next;
  }

  /* Each subject is scaled to 100, so four subjects give a score out of 400. */
  function score(session, questionsById) {
    const subjects = session.subjects.map(subject => {
      let correct = 0, answered = 0;
      const topics = {};
      for (const id of subject.questionIds) {
        const q = questionsById[id];
        const given = session.answers[id];
        const right = q && given === q.answer;
        if (given !== undefined) answered += 1;
        if (right) correct += 1;
        const topic = q?.topic || "General";
        topics[topic] = topics[topic] || { correct: 0, total: 0 };
        topics[topic].total += 1;
        if (right) topics[topic].correct += 1;
      }
      const total = subject.questionIds.length;
      return { name: subject.name, correct, answered, total, score: total ? Math.round(correct / total * SUBJECT_MARKS) : 0, topics };
    });
    return {
      subjects,
      total: subjects.reduce((sum, subject) => sum + subject.score, 0),
      max: subjects.length * SUBJECT_MARKS,
      answered: subjects.reduce((sum, subject) => sum + subject.answered, 0),
      questions: subjects.reduce((sum, subject) => sum + subject.total, 0)
    };
  }

  /* Keyboard map used by JAMB CBT centres: A–D select, N next, P previous, S submit, F flag. */
  function keyAction(key) {
    const k = String(key || "").toUpperCase();
    if (["A", "B", "C", "D", "E"].includes(k)) return { type: "answer", index: k.charCodeAt(0) - 65 };
    if (k === "N" || k === "ARROWRIGHT") return { type: "next" };
    if (k === "P" || k === "ARROWLEFT") return { type: "prev" };
    if (k === "S") return { type: "submit" };
    if (k === "F") return { type: "flag" };
    return null;
  }

  /* Autosave: write on every change. Storage is anything with getItem/setItem/removeItem. */
  function save(storage, session) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(session));
      return true;
    } catch {
      return false;
    }
  }

  function valid(session) {
    return session && session.version === VERSION && Array.isArray(session.subjects) && session.subjects.length
      && session.subjects.every(subject => Array.isArray(subject.questionIds) && subject.questionIds.length)
      && Number.isFinite(session.remainingMs) && Number.isFinite(session.lastTick)
      && session.answers && typeof session.answers === "object" && session.current
      && session.subjects[session.current.s]?.questionIds[session.current.i] !== undefined;
  }

  /* Resume after refresh or power loss. Returns null for missing or corrupt saves. */
  function load(storage, now = Date.now()) {
    let parsed;
    try {
      parsed = JSON.parse(storage.getItem(STORAGE_KEY) || "null");
    } catch {
      return null;
    }
    if (!valid(parsed)) return null;
    return tick(parsed, now);
  }

  function clear(storage) {
    try { storage.removeItem(STORAGE_KEY); } catch { /* storage unavailable */ }
  }

  function progress(session) {
    return session.subjects.map((subject, s) => ({
      name: subject.name,
      items: subject.questionIds.map((id, i) => ({
        id, i, answered: session.answers[id] !== undefined, flagged: Boolean(session.flags[id]),
        current: session.current.s === s && session.current.i === i
      }))
    }));
  }

  /* On-screen calculator: a small recursive-descent parser (no eval).
     Supports + − × ÷ ^ %, parentheses, unary minus and sqrt(). */
  function calculate(input) {
    const src = String(input).replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/√/g, "sqrt").replace(/\s+/g, "");
    let pos = 0;
    const peek = () => src[pos];
    const fail = () => { throw new Error("Invalid expression"); };
    function number() {
      const match = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(src.slice(pos));
      if (!match) fail();
      pos += match[0].length;
      return parseFloat(match[0]);
    }
    function primary() {
      if (peek() === "(") { pos += 1; const v = expr(); if (peek() !== ")") fail(); pos += 1; return v; }
      if (src.startsWith("sqrt", pos)) { pos += 4; const v = primary(); if (v < 0) fail(); return Math.sqrt(v); }
      if (peek() === "-") { pos += 1; return -power(); }
      if (peek() === "+") { pos += 1; return power(); }
      return number();
    }
    function postfix() {
      let v = primary();
      while (peek() === "%") { pos += 1; v /= 100; }
      return v;
    }
    function power() {
      const base = postfix();
      if (peek() === "^") { pos += 1; return Math.pow(base, power()); }
      return base;
    }
    function term() {
      let v = power();
      while (peek() === "*" || peek() === "/") {
        const op = src[pos++];
        const r = power();
        if (op === "/" && r === 0) fail();
        v = op === "*" ? v * r : v / r;
      }
      return v;
    }
    function expr() {
      let v = term();
      while (peek() === "+" || peek() === "-") v = src[pos++] === "+" ? v + term() : v - term();
      return v;
    }
    if (!src) fail();
    const value = expr();
    if (pos !== src.length || !Number.isFinite(value)) fail();
    return Math.round(value * 1e10) / 1e10;
  }


  /* Share card content for WhatsApp status. Always says "practice", never implies an official result. */
  function shareCard(result, { mode = "jamb", label = "", name = "" } = {}) {
    const correct = result.subjects.reduce((sum, subject) => sum + subject.correct, 0);
    const jamb = mode === "jamb";
    return {
      kicker: "GradePath",
      title: jamb ? "My JAMB practice mock" : "My practice set" + (label ? ": " + String(label).slice(0, 40) : ""),
      headline: jamb ? result.total + " / " + result.max : correct + " / " + result.questions + " correct",
      bars: result.subjects.map(subject => ({ name: subject.name, value: subject.score, text: jamb ? subject.score + " / 100" : subject.correct + " / " + subject.total })),
      name: String(name || "").trim().slice(0, 45),
      footer: "Practice " + (jamb ? "mock" : "set") + " on GradePath · not an official exam result"
    };
  }

  const cbt = { STORAGE_KEY, MAX_GAP_MS, JAMB_MINUTES, createSession, tick, remaining, formatTime, currentId, answer, toggleFlag, goTo, step, submit, score, keyAction, save, load, clear, progress, calculate, valid, shareCard };
  if (typeof module !== "undefined" && module.exports) module.exports = cbt;
  else root.GradePathCBT = cbt;
})(globalThis);
