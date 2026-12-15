/* Retention logic: study streak with a weekly freeze, weekly goal pace, exam countdown.
   Pure functions on YYYY-MM-DD strings; no DOM. Loads in the browser (window.GradePathRetention) and in tests. */
(function (root) {
  "use strict";

  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const toDate = day => new Date(day + "T12:00:00Z");
  const shift = (day, n) => { const d = toDate(day); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const between = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);
  const monday = day => shift(day, -((toDate(day).getUTCDay() + 6) % 7));
  function check(day, name) { if (!DAY.test(day || "")) throw new Error(name + " must be YYYY-MM-DD"); }

  /* Days with study activity: completed tasks, practice attempts and finished mocks. */
  function activeDays({ tasks = [], attempts = [], mocks = [] } = {}) {
    const days = new Set();
    for (const task of tasks) if (DAY.test(task?.completed || "")) days.add(task.completed);
    for (const attempt of attempts) if (DAY.test(attempt?.date || "")) days.add(attempt.date);
    for (const mock of mocks) if (DAY.test(mock?.day || "")) days.add(mock.day);
    return days;
  }

  /* Current streak counting back from today. Today not done yet does not break it (the day is not over).
     Each Monday–Sunday week has `freezesPerWeek` automatic freezes: a missed day inside the streak is covered
     if a freeze is left for that week. Frozen days keep the streak alive but do not add to the count. */
  function streak(days, today, { freezesPerWeek = 1 } = {}) {
    check(today, "today");
    const set = days instanceof Set ? days : new Set(days);
    const todayDone = set.has(today);
    let cursor = todayDone ? today : shift(today, -1);
    let count = 0, oldest = null;
    const frozen = [];
    const used = new Map();
    for (let guard = 0; guard < 3660; guard++) {
      if (set.has(cursor)) { count += 1; oldest = cursor; }
      else {
        const week = monday(cursor);
        if ((used.get(week) || 0) >= freezesPerWeek) break;
        used.set(week, (used.get(week) || 0) + 1);
        frozen.push(cursor);
      }
      cursor = shift(cursor, -1);
    }
    /* Freezes older than the streak's first active day protect nothing: drop them. */
    const kept = oldest ? frozen.filter(day => day > oldest) : [];
    const thisWeek = monday(today);
    const freezeLeft = Math.max(0, freezesPerWeek - kept.filter(day => monday(day) === thisWeek).length);
    return { current: count, todayDone, frozenDays: kept, freezeLeft, best: Math.max(count, longestRun(set)) };
  }

  function longestRun(set) {
    let best = 0;
    for (const day of set) {
      if (set.has(shift(day, -1))) continue;
      let length = 1;
      while (set.has(shift(day, length))) length += 1;
      best = Math.max(best, length);
    }
    return best;
  }

  /* Weekly goal pace. Expected minutes grow evenly through the week (Monday = 1/7). */
  function weekPace(tasks, goal, today) {
    check(today, "today");
    const start = monday(today), end = shift(start, 6);
    const minutes = tasks.filter(task => DAY.test(task?.completed || "") && task.completed >= start && task.completed <= end)
      .reduce((sum, task) => sum + (Number(task.minutes) || 0), 0);
    const elapsed = between(start, today) + 1;
    const expected = Math.round(goal * elapsed / 7);
    const status = minutes >= goal ? "done" : minutes >= expected ? "on-track" : minutes >= expected * 0.6 ? "slightly-behind" : "behind";
    return { minutes, goal, expected, status, percent: goal ? Math.min(100, Math.round(minutes / goal * 100)) : 0 };
  }

  /* Nearest upcoming exam from exam plans: { JAMB: { date }, WAEC: {...} }. */
  function nextExam(exams, today) {
    check(today, "today");
    return Object.entries(exams || {})
      .filter(([, plan]) => DAY.test(plan?.date || "") && plan.date >= today)
      .map(([name, plan]) => ({ name, date: plan.date, days: between(today, plan.date) }))
      .sort((a, b) => a.days - b.days)[0] || null;
  }

  /* Countdown line for the home screen. On track = keeping weekly-goal pace. */
  function countdown(exams, tasks, goal, today) {
    const exam = nextExam(exams, today);
    if (!exam) return null;
    const pace = weekPace(tasks, goal, today);
    const onTrack = pace.status === "done" || pace.status === "on-track";
    const when = exam.days === 0 ? "today" : exam.days === 1 ? "tomorrow" : "in " + exam.days + " days";
    return { ...exam, pace, onTrack, label: exam.name + " " + when + " · " + (onTrack ? "on track" : "behind this week's goal") };
  }

  const retention = { activeDays, streak, longestRun, weekPace, nextExam, countdown, monday, shift };
  if (typeof module !== "undefined" && module.exports) module.exports = retention;
  else root.GradePathRetention = retention;
})(globalThis);
