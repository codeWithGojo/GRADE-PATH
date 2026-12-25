import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
const C = createRequire(import.meta.url)("../core.js");

const task = (title, course = "") => ({ id: title, title, course, date: "2026-12-28", minutes: 25, completed: "" });
const old = extra => ({ ...C.blankState(), version: 3, spaces: undefined, university: undefined, bookmarks: undefined, ...extra });
const term = { id: "t1", name: "SS 3, First Term", subjects: [{ name: "Mathematics", score: 70 }] }, semester = (name, courses) => ({ id: name, name, courses });
const all = state => [...state.tasks, ...Object.values(state.spaces).flatMap(space => space.tasks)].map(t => t.title).sort();

test("switching modes puts one Study Room away and brings the other back exactly, any number of times", () => {
  const state = C.normalizeState({ ...C.blankState(), mode: "secondary", weeklyGoal: 90, tasks: [task("Quadratics")], schoolTerms: [term], exams: { JAMB: { date: "2027-04-01", target: 280, subjects: [{ name: "Use of English", confidence: 3 }] } } });
  const before = structuredClone(state);
  assert.equal(C.enterMode(state, "university"), true);
  assert.deepEqual([state.mode, state.tasks, state.weeklyGoal], ["university", [], 120]);
  state.tasks.push(task("Read OS chapter 3", "CSC304")); state.semesters.push(semester("100 level", [{ code: "CSC101", subject: "", units: 3, grade: "A" }]));
  C.enterMode(state, "secondary");
  assert.deepEqual([state.tasks, state.weeklyGoal, state.schoolTerms, state.exams], [before.tasks, 90, before.schoolTerms, before.exams]);
  C.enterMode(state, "university"); assert.deepEqual(state.tasks.map(t => t.title), ["Read OS chapter 3"]);
  assert.equal(C.enterMode(state, "university"), false); assert.equal(C.enterMode(state, "nursery"), false); assert.equal(state.mode, "university");
  assert.deepEqual(C.normalizeState(JSON.parse(JSON.stringify(state))), state, "nothing is lost by saving and opening again");
  const has = C.holdings(state); assert.deepEqual([has.university.tasks, has.university.semesters, has.secondary.tasks, has.secondary.schoolTerms, has.secondary.exams], [1, 1, 1, 1, 1]);
});

test("an existing student's shared Study Room is sorted once, and every record is kept", () => {
  const both = C.normalizeState(old({ mode: "secondary", schoolTerms: [term], semesters: [semester("100 level", [{ code: "MTH101", subject: "", units: 3, grade: "B" }])],
    tasks: [task("a", "CSC304"), task("b", "MATHS"), task("c")], profiles: [{ code: "MTH 101", name: "Calculus", confidence: 2 }, { code: "BIOLOGY", name: "Biology", confidence: 4 }],
    attempts: [{ date: "2026-12-01", correct: 5, total: 10, topic: "Waves", exam: "JAMB", course: "" }, { date: "2026-12-02", correct: 6, total: 10, topic: "Scheduling", exam: "", course: "CSC304" }],
    questions: [{ id: "q1", prompt: "p", options: ["a", "b", "c", "d"], answer: 0, exams: ["WAEC"], topic: "x" }], mistakes: [{ id: "q1", due: "2026-12-30", streak: 0 }, { id: "built-in", due: "2026-12-30", streak: 1 }], weeklyGoal: 200 }));
  assert.deepEqual([both.tasks.map(t => t.title), both.spaces.university.tasks.map(t => t.title)], [["b", "c"], ["a"]]);
  assert.deepEqual([both.profiles.map(p => p.code), both.spaces.university.profiles.map(p => p.code)], [["BIOLOGY"], ["MTH101"]]);
  assert.deepEqual([both.attempts.map(a => a.topic), both.spaces.university.attempts.map(a => a.topic)], [["Waves"], ["Scheduling"]]);
  assert.deepEqual([both.questions.length, both.mistakes.map(m => m.id), both.spaces.university.mistakes.map(m => m.id)], [1, ["q1", "built-in"], ["built-in"]]);
  assert.deepEqual([both.weeklyGoal, both.spaces.university.weeklyGoal], [200, 200]);
  /* Only secondary results: "MTH 101" is their own label, so nothing moves to a mode they have never used. */
  const one = C.normalizeState(old({ mode: "secondary", schoolTerms: [term], tasks: [task("a", "MTH101"), task("b")] }));
  assert.deepEqual([one.tasks.length, one.spaces.university.tasks.length], [2, 0]);
  /* A university student who last looked at Secondary finds their work in University. */
  const away = C.normalizeState(old({ mode: "secondary", semesters: [semester("100 level", [{ code: "MTH101", subject: "", units: 3, grade: "B" }])], tasks: [task("a"), task("b")] }));
  assert.deepEqual([away.tasks.length, away.spaces.university.tasks.length], [0, 2]);
  for (const state of [both, one, away]) assert.deepEqual(C.normalizeState(state), state, "sorted once only");
  assert.deepEqual(all(both), ["a", "b", "c"]);
});

test("a page from before separate modes can save without wiping University courses or the other mode", () => {
  const saved = C.normalizeState({ ...C.blankState(), mode: "university", tasks: [task("uni task")], university: { terms: [{ id: "u1", session: "2026/2027", part: 1, courses: [{ code: "CSC 301", units: 3 }] }] }, spaces: { secondary: { tasks: [task("school task")] } } });
  const same = C.normalizeState(C.keepFromOlder(saved, old({ mode: "university", tasks: [task("uni task"), task("new")] })));
  assert.deepEqual([same.tasks.length, same.spaces.secondary.tasks[0].title, same.university.terms[0].courses[0].code], [2, "school task", "CSC301"]);
  const switched = C.normalizeState(C.keepFromOlder(saved, old({ mode: "secondary", tasks: [task("uni task"), task("new")] })));
  assert.deepEqual([switched.mode, switched.tasks.map(t => t.title), switched.spaces.university.tasks.map(t => t.title)], ["secondary", ["school task"], ["uni task", "new"]]);
});

test("university records are checked: bad courses, clashing codes, unknown semesters and impossible times are left out", () => {
  const { university: u } = C.normalizeState({ ...C.blankState(), university: { profile: { institution: " UNILAG ", level: "900" }, current: "gone",
    terms: [{ id: "a", session: "2026/2027", part: 2, level: "200", limit: 0, courses: [{ code: "csc 201", units: 3, kind: "odd" }, { code: "CSC201", units: 2 }, { code: "", units: 3 }, { code: "MTH201", units: 99 }] }, { id: "b", session: "next year" }],
    timetable: [{ term: "a", code: "CSC201", day: 1, start: "08:00", end: "10:00" }, { term: "a", code: "CSC201", day: 1, start: "10:00", end: "08:00" }, { term: "b", code: "CSC201", day: 2, start: "08:00", end: "09:00" }],
    assignments: [{ term: "a", title: "Essay", score: 12, outOf: 10 }, { term: "z", title: "Lost" }] } });
  assert.deepEqual([u.profile.institution, u.profile.level, u.current], ["UNILAG", "", "a"]);
  assert.deepEqual(u.terms, [{ id: "a", session: "2026/2027", part: 2, level: "200", limit: 24, semester: "", courses: [{ code: "CSC201", title: "", units: 3, kind: "core", carryover: false }] }]);
  assert.equal(u.timetable.length, 1); assert.deepEqual(u.assignments.map(a => [a.title, a.score, a.outOf]), [["Essay", null, null]]);
});

test("a finished semester becomes results; a failed course is a carryover until it is passed", () => {
  const state = C.normalizeState({ ...C.blankState(), university: { current: "a", terms: [{ id: "a", session: "2025/2026", part: 1, level: "100", courses: [{ code: "MTH101", title: "Calculus", units: 3 }, { code: "CSC101", title: "Computing", units: 2 }] }, { id: "b", session: "2025/2026", part: 2, level: "100", courses: [{ code: "MTH101", title: "Calculus", units: 3, carryover: true }] }] } });
  assert.throws(() => C.gradeTerm(state, "a", { MTH101: "F" }), /every course/); assert.equal(state.semesters.length, 0);
  C.gradeTerm(state, "a", { MTH101: "F", CSC101: "A" });
  assert.deepEqual([state.semesters[0].name, C.overall(state).gpa], ["100 level, First semester, 2025/2026", 2]);
  assert.deepEqual(C.carryovers(state).map(c => [c.code, c.units, c.failed, c.registered]), [["MTH101", 3, 1, false]]);
  state.university.current = "b"; assert.equal(C.carryovers(state)[0].registered, true);
  C.gradeTerm(state, "a", { MTH101: "E", CSC101: "A" }); assert.equal(state.semesters.length, 1, "correcting grades changes the same semester"); assert.deepEqual(C.carryovers(state), []);
  C.gradeTerm(state, "a", { MTH101: "F", CSC101: "A" }); C.gradeTerm(state, "b", { MTH101: "B" }); assert.deepEqual([state.semesters.length, C.carryovers(state)], [2, []]);
  assert.deepEqual(C.courseAreas(state).map(a => [a.area, a.courses]), [["MTH", 2], ["CSC", 1]], "weakest first");
});

test("school marks keep their CA and exam parts only when the parts add up", () => {
  assert.deepEqual(C.schoolSubjects([{ name: "Maths", score: 70, ca: 25, exam: 45 }, { name: "Biology", score: 70, ca: 25, exam: 60 }, { name: "Physics", score: 50 }]), [{ name: "Maths", score: 70, ca: 25, exam: 45 }, { name: "Biology", score: 70 }, { name: "Physics", score: 50 }]);
});

test("the account keeps the mode and each mode's school, and an old page can't wipe the workspace", async () => {
  const config = settings({}); config.database = ":memory:"; const { server } = createApp(config); await new Promise(done => server.listen(0, "127.0.0.1", done)); const base = "http://127.0.0.1:" + server.address().port;
  let cookie = ""; const call = async (path, method = "GET", body) => { const r = await fetch(base + "/api" + path, { method, headers: { "content-type": "application/json", cookie, ...(method === "GET" ? {} : { origin: base }) }, body: body && JSON.stringify(body) }); cookie ||= r.headers.get("set-cookie")?.split(";")[0] || ""; return { status: r.status, data: await r.json() }; };
  try {
    assert.equal((await call("/account/study-profile", "PUT", { mode: "university" })).status, 401);
    await call("/register", "POST", { email: "modes@example.com", password: "a long enough password" });
    const profile = async body => (await call("/account/study-profile", "PUT", body)).data.account.studyProfile;
    await profile({ mode: "secondary", school: "Unity College", course: "Science" }); await call("/account/week-ahead", "PUT", { enabled: false });
    let p = await profile({ mode: "university" }); assert.deepEqual([p.mode, p.school, p.course], ["university", "", ""], "a school's name isn't shown as a university");
    p = await profile({ mode: "university", school: "UNILAG", course: "Computer Science" }); p = await profile({ mode: "secondary" }); assert.deepEqual([p.mode, p.school, p.course], ["secondary", "Unity College", "Science"]);
    p = await profile({ mode: "university" }); assert.deepEqual([p.school, p.course], ["UNILAG", "Computer Science"]);
    assert.equal((await call("/account/study-profile", "PUT", { mode: "college" })).status, 400); assert.equal((await call("/status")).data.account.studyProfile.mode, "university", "a refused change alters nothing");
    const state = C.normalizeState({ ...C.blankState(), tasks: [task("uni")], university: { terms: [{ id: "u", session: "2026/2027", courses: [{ code: "CSC301", units: 3 }] }] }, spaces: { secondary: { tasks: [task("school")] } } });
    const first = await call("/workspace", "PUT", { backup: state }); assert.equal(first.status, 200);
    assert.equal((await call("/workspace", "PUT", { backup: old({ mode: "university", tasks: [task("uni"), task("more")] }), base: first.data.updated })).status, 200);
    const { backup } = (await call("/workspace")).data; assert.deepEqual([backup.tasks.length, backup.spaces.secondary.tasks[0].title, backup.university.terms[0].courses.length], [2, "school", 1]);
  } finally { await new Promise(done => server.close(done)); }
});
