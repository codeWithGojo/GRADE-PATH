/* GradePath's data and calculations. These functions also run in the tests. */
(function (root) {
  "use strict";

  const letters = ["A", "B", "C", "D", "E", "F"];
  const gradeDefaults = {
    5: { A: 5, B: 4, C: 3, D: 2, E: 1, F: 0 },
    4: { A: 4, B: 3, C: 2, D: 1, E: 0, F: 0 }
  };
  const storageKey = "gradepath-v2";
  const exams = ["WAEC", "NECO", "JAMB", "BECE"];
  const collator = new Intl.Collator(undefined, { sensitivity: "base" });

  function id() {
    return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function clean(value, length = 120) {
    return typeof value === "string" ? value.trim().slice(0, length) : "";
  }

  function courseCode(value) {
    return clean(value, 24).toUpperCase().replace(/\s+/g, "");
  }

  function localDay(value = new Date()) {
    const date = new Date(value);
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  }

  function shiftDay(days, start = localDay()) {
    const date = new Date(start + "T12:00:00");
    date.setDate(date.getDate() + days);
    return localDay(date);
  }

  function weekStart(day = localDay()) {
    const weekday = new Date(day + "T12:00:00").getDay();
    return shiftDay(-((weekday + 6) % 7), day);
  }

  function daysBetween(from, to) {
    return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000);
  }

  function dateText(date) {
    if (!date) return "";
    return new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" }).format(new Date(date + "T12:00:00"));
  }

  function validDate(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  }

  function validLink(value) {
    try {
      const url = new URL(value);
      return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
    } catch {
      return "";
    }
  }

  /* What a student keeps in the Study Room belongs to the education mode they are in. The mode in use sits at the top of the
     state, where every page reads it; the other one waits in state.spaces until they switch back. */
  const MODES = ["university", "secondary"];
  const LISTS = ["profiles", "materials", "notes", "tasks", "questions", "attempts", "mistakes", "bookmarks"];
  const otherMode = mode => mode === "secondary" ? "university" : "secondary";
  const blankSpace = () => ({ weeklyGoal: 120, ...Object.fromEntries(LISTS.map(key => [key, []])) });
  const blankUniversity = () => ({ profile: { institution: "", faculty: "", department: "", programme: "", level: "" }, terms: [], current: "", timetable: [], assignments: [] });
  const universityLevels = ["100", "200", "300", "400", "500", "600", "700", "ND 1", "ND 2", "HND 1", "HND 2", "Postgraduate"];
  const courseKinds = ["core", "required", "elective"];

  function blankState() {
    return {
      version: 4, spaces: {}, university: blankUniversity(), saved: [], bookmarks: [], mode: globalThis.GradePathBox || globalThis.GradePathApp ? "secondary" : "university", schoolClass: "SS 3", schoolTarget: 75, schoolTerms: [],
      scale: 5, points: { ...gradeDefaults[5] }, replace: false, semesters: [],
      weeklyGoal: 120, graduationGoal: null, profiles: [], materials: [], notes: [], tasks: [], questions: [], attempts: [], mistakes: [],
      project: { title: "", milestones: [] }, labDrafts: {}, labPassed: [], assessment: null, exams: {}, selectedExam: "WAEC"
    };
  }

  function shortList(value, limit) {
    return Array.isArray(value) ? value.slice(0, limit) : [];
  }

  function courseRecord(course) {
    const units = Number(course?.units);
    if (!Number.isInteger(units) || units < 1 || units > 60 || !letters.includes(course?.grade)) return null;
    return { code: courseCode(course.code), subject: clean(course.subject, 40), units, grade: course.grade };
  }

  function questionRecord(question) {
    const options = shortList(question?.options, 4).map(option => clean(option, 220));
    const prompt = clean(question?.prompt, 420);
    if (!prompt || options.length !== 4 || options.some(option => !option)
      || !Number.isInteger(question.answer) || question.answer < 0 || question.answer > 3) return null;
    return {
      id: clean(question.id, 90) || id(), course: courseCode(question.course),
      topic: clean(question.topic, 60) || "General", prompt, options, answer: question.answer,
      exams: shortList(question.exams, exams.length).filter(exam => exams.includes(exam)), subject: clean(question.subject, 55),
      explanation: clean(question.explanation, 550) || "Review this topic and try the question again."
    };
  }

  /* One mode's Study Room, checked. */
  function normalizeSpace(source) {
    const space = blankSpace();
    if (!source || typeof source !== "object") return space;
    if (Number.isInteger(source.weeklyGoal) && source.weeklyGoal >= 5 && source.weeklyGoal <= 10080) space.weeklyGoal = source.weeklyGoal;
    space.profiles = shortList(source.profiles, 150).map(profile => ({
      code: courseCode(profile?.code), name: clean(profile?.name, 80), topic: clean(profile?.topic, 60),
      date: validDate(profile?.date) ? profile.date : "", confidence: Math.max(1, Math.min(5, Number(profile?.confidence) || 3))
    })).filter(profile => profile.code);
    space.materials = shortList(source.materials, 200).map(item => ({
      id: clean(item?.id, 90) || id(), title: clean(item?.title, 100), course: courseCode(item?.course),
      topic: clean(item?.topic, 60), url: validLink(item?.url)
    })).filter(item => item.title && item.url);
    space.notes = shortList(source.notes, 15).map(note => ({
      id: clean(note?.id, 90) || id(), title: clean(note?.title, 100), course: courseCode(note?.course),
      kind: note?.kind === "pdf" ? "pdf" : "text",
      pages: shortList(note?.pages, 30).map(page => ({
        number: Number.isInteger(page?.number) && page.number > 0 ? page.number : 1,
        text: clean(page?.text, 6500)
      })).filter(page => page.text)
    })).filter(note => note.title && note.pages.length);
    space.tasks = shortList(source.tasks, 400).map(task => ({
      id: clean(task?.id, 90) || id(), title: clean(task?.title, 120), course: courseCode(task?.course),
      date: validDate(task?.date) ? task.date : localDay(),
      minutes: Number.isInteger(task?.minutes) && task.minutes >= 5 && task.minutes <= 300 ? task.minutes : 25,
      completed: validDate(task?.completed) ? task.completed : ""
    })).filter(task => task.title);
    space.questions = shortList(source.questions, 180).map(questionRecord).filter(Boolean);
    space.attempts = shortList(source.attempts, 150).map(attempt => ({
      date: validDate(attempt?.date) ? attempt.date : localDay(),
      mock: attempt?.exam === "JAMB" && Number.isInteger(attempt.mock) && attempt.mock >= 0 && attempt.mock <= 400 ? attempt.mock : null,
      correct: Math.max(0, Math.min(180, Number(attempt?.correct) || 0)),
      total: Math.max(1, Math.min(180, Number(attempt?.total) || 1)),
      topic: clean(attempt?.topic, 60), course: courseCode(attempt?.course),
      exam: exams.includes(attempt?.exam) ? attempt.exam : "", subject: clean(attempt?.subject, 55)
    }));
    space.mistakes = shortList(source.mistakes, 220).map(item => ({
      id: clean(item?.id, 90), due: validDate(item?.due) ? item.due : localDay(),
      streak: Math.max(0, Math.min(4, Number(item?.streak) || 0))
    })).filter(item => item.id);
    space.bookmarks = [...new Set(shortList(source.bookmarks, 200).map(item => clean(item, 90)).filter(Boolean))];
    return space;
  }

  const clock = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value || "") ? value : "";
  function universityCourse(course) {
    const code = courseCode(course?.code), units = Number(course?.units);
    if (!code || !Number.isInteger(units) || units < 1 || units > 60) return null;
    return { code, title: clean(course.title, 80), units, kind: courseKinds.includes(course.kind) ? course.kind : "core", carryover: course.carryover === true };
  }
  function normalizeUniversity(source) {
    const uni = blankUniversity();
    if (!source || typeof source !== "object") return uni;
    const about = source.profile || {};
    uni.profile = { institution: clean(about.institution, 90), faculty: clean(about.faculty, 80), department: clean(about.department, 80), programme: clean(about.programme, 90), level: universityLevels.includes(about.level) ? about.level : "" };
    uni.terms = shortList(source.terms, 30).map(term => {
      const seen = new Set();
      return { id: clean(term?.id, 90) || id(), session: /^\d{4}\/\d{4}$/.test(term?.session || "") ? term.session : "", part: [1, 2, 3].includes(term?.part) ? term.part : 1,
        level: universityLevels.includes(term?.level) ? term.level : "", limit: Number.isInteger(term?.limit) && term.limit >= 1 && term.limit <= 60 ? term.limit : 24, semester: clean(term?.semester, 90),
        courses: shortList(term?.courses, 30).map(universityCourse).filter(course => course && !seen.has(course.code) && seen.add(course.code)) };
    }).filter(term => term.session);
    const known = new Set(uni.terms.map(term => term.id));
    uni.current = known.has(source.current) ? source.current : uni.terms.at(-1)?.id || "";
    uni.timetable = shortList(source.timetable, 120).map(slot => ({ id: clean(slot?.id, 90) || id(), term: clean(slot?.term, 90), code: courseCode(slot?.code), day: [1, 2, 3, 4, 5, 6, 7].includes(slot?.day) ? slot.day : 0,
      start: clock(slot?.start), end: clock(slot?.end), place: clean(slot?.place, 60) })).filter(slot => known.has(slot.term) && slot.code && slot.day && slot.start && slot.end > slot.start);
    uni.assignments = shortList(source.assignments, 300).map(item => {
      const outOf = Number.isFinite(item?.outOf) && item.outOf > 0 && item.outOf <= 1000 ? item.outOf : null, score = outOf !== null && Number.isFinite(item?.score) && item.score >= 0 && item.score <= outOf ? item.score : null;
      return { id: clean(item?.id, 90) || id(), term: clean(item?.term, 90), code: courseCode(item?.code), title: clean(item?.title, 120), due: validDate(item?.due) ? item.due : "", done: validDate(item?.done) ? item.done : "", score, outOf: score === null ? null : outOf };
    }).filter(item => known.has(item.term) && item.title);
    return uni;
  }

  /* The student's saved library: note topics, diagrams, worked solutions, questions and their own past university questions, in both modes.
     data is small JSON the page that made it understands. Newest first. */
  const savedKinds = ["topic", "diagram", "solution", "question", "past"];
  function savedList(source) {
    const seen = new Set();
    return shortList(source, 400).map(item => {
      let data = null;
      try { const text = JSON.stringify(item?.data ?? null); if (text.length <= 12000) data = JSON.parse(text); } catch { /* saved without it */ }
      return { id: clean(item?.id, 90) || id(), kind: item?.kind, ref: clean(item?.ref, 120), title: clean(item?.title, 160), course: clean(item?.course, 60), topic: clean(item?.topic, 120), note: clean(item?.note, 2000), at: Number.isFinite(item?.at) && item.at > 0 ? item.at : 0, data };
    }).filter(item => savedKinds.includes(item.kind) && item.title && !seen.has(item.id) && seen.add(item.id));
  }

  /* Before version 4 both modes shared one Study Room. Each record goes to the mode it belongs to; nothing is dropped.
     Someone with results in one mode only gets everything there. With both, a code like CSC304 is University and MATHS is Secondary.
     Whatever gives no clue stays in the mode in use. */
  function separateSpaces(state) {
    const secondary = state.schoolTerms.length > 0 || Object.keys(state.exams).length > 0;
    const university = state.semesters.length > 0 || Boolean(state.graduationGoal) || Boolean(state.project.title || state.project.milestones.length) || Boolean(state.assessment);
    const only = secondary === university ? "" : secondary ? "secondary" : "university", byCode = code => !code ? "" : /^[A-Z]{2,5}\d{3}/.test(code) ? "university" : /\d/.test(code) ? "" : "secondary";
    const kept = blankSpace(), moved = blankSpace(), custom = new Map(state.questions.map(question => [question.id, question]));
    kept.weeklyGoal = moved.weeklyGoal = state.weeklyGoal;
    const home = (key, item) => {
      if (key === "attempts" && item.exam) return "secondary";
      if (key === "questions" && item.exams.length) return "secondary";
      if (key === "mistakes") { const question = custom.get(item.id); return question ? home("questions", question) : only; }
      return only || byCode(item.course || (key === "profiles" ? item.code : "")) || state.mode;
    };
    for (const key of LISTS) for (const item of state[key]) {
      const where = key === "bookmarks" ? state.mode : home(key, item);
      if (key === "mistakes" && !where) { kept[key].push(item); moved[key].push({ ...item }); } // a built-in question can be due in both
      else (where === state.mode ? kept : moved)[key].push(item);
    }
    Object.assign(state, kept);
    state.spaces = { [otherMode(state.mode)]: moved };
  }

  /* Puts this mode's Study Room away and brings the other one back. Results, terms and courses are always kept apart by name. */
  function enterMode(state, mode) {
    if (!MODES.includes(mode) || state.mode === mode) return false;
    const away = Object.fromEntries(["weeklyGoal", ...LISTS].map(key => [key, state[key]]));
    Object.assign(state, normalizeSpace(state.spaces?.[mode]));
    state.spaces = { [state.mode]: away };
    state.mode = mode;
    return true;
  }

  /* How much is saved in each mode, for Settings and for checking that a copy hasn't lost anything. */
  function holdings(state) {
    const count = (mode, own) => { const space = state.mode === mode ? state : state.spaces?.[mode] || blankSpace(); return { ...own, ...Object.fromEntries(LISTS.map(key => [key, space[key].length])) }; };
    return { university: count("university", { semesters: state.semesters.length, registered: state.university.terms.length, assignments: state.university.assignments.length }),
      secondary: count("secondary", { schoolTerms: state.schoolTerms.length, exams: Object.keys(state.exams).length }) };
  }

  /* A page left open since before version 4 can still save. It knows one shared Study Room and nothing of University courses, so what it
     can't see is taken from the copy already saved, and its lists go back to the mode they were loaded from. */
  function keepFromOlder(saved, incoming) {
    /* A page from before the saved library sends none: keep what is stored. */
    if (saved?.saved?.length && incoming && typeof incoming === "object" && !Array.isArray(incoming.saved)) incoming = { ...incoming, saved: saved.saved };
    if (!saved || saved.version !== 4 || !incoming || incoming.version === 4) return incoming;
    const lists = source => Object.fromEntries(["weeklyGoal", ...LISTS].map(key => [key, key === "bookmarks" ? saved.bookmarks : source[key]]));
    const mode = incoming.mode === "secondary" ? "secondary" : "university", same = mode === saved.mode;
    return { ...incoming, ...(same ? { bookmarks: saved.bookmarks } : saved.spaces?.[mode] || blankSpace()), version: 4, university: saved.university, spaces: same ? saved.spaces : { [saved.mode]: lists(incoming) } };
  }

  // Supports both the previous single-file calculator and this edition's backup format.
  function normalizeState(source) {
    if (!source || typeof source !== "object" || ![4, 5].includes(source.scale) || !Array.isArray(source.semesters)) {
      throw new Error("Choose a valid GradePath backup file.");
    }
    const state = blankState();
    const goal = source.graduationGoal;
    if (goal && Number.isInteger(goal.units) && goal.units >= 1 && goal.units <= 400 &&
        [goal.target, goal.future].every(n => Number.isFinite(n) && n >= 0 && n <= source.scale)) {
      state.graduationGoal = { units: goal.units, target: goal.target, future: goal.future };
    }
    state.saved = savedList(source.saved);
    state.mode = source.mode === "secondary" ? "secondary" : "university";
    state.schoolClass = ["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"].includes(source.schoolClass) ? source.schoolClass : "SS 3";
    state.schoolTarget = Number.isFinite(source.schoolTarget) && source.schoolTarget >= 0 && source.schoolTarget <= 100 ? source.schoolTarget : 75;
    state.schoolTerms = shortList(source.schoolTerms, 30).map(term => ({
      id: clean(term?.id, 90) || id(), name: clean(term?.name, 60),
      subjects: schoolSubjects(term?.subjects)
    })).filter(term => term.name && term.subjects.length);
    state.project.title = clean(source.project?.title, 120);
    state.project.milestones = shortList(source.project?.milestones, 30).map(item => ({
      id: clean(item?.id, 90) || id(), title: clean(item?.title, 150),
      date: validDate(item?.date) ? item.date : "", done: item?.done === true
    })).filter(item => item.title);
    state.scale = source.scale;
    state.replace = source.replace === true;
    state.points = Object.fromEntries(letters.map(letter => {
      const points = source.points?.[letter];
      return [letter, typeof points === "number" && Number.isFinite(points) && points >= 0 && points <= state.scale
        ? points : gradeDefaults[state.scale][letter]];
    }));
    state.semesters = shortList(source.semesters, 100).map(semester => ({
      id: clean(semester?.id, 90) || id(), name: clean(semester?.name, 60),
      courses: shortList(semester?.courses, 60).map(courseRecord).filter(Boolean)
    })).filter(term => term.name && term.courses.length);
    state.labDrafts = Object.fromEntries(["html-form", "weighted-gpa", "revision-list", "responsive-grid"].flatMap(lesson => {
      const code = source.labDrafts?.[lesson];
      return typeof code === "string" ? [[lesson, code.slice(0, 12_000)]] : [];
    }));
    state.labPassed = shortList(source.labPassed, 4).filter(lesson => ["html-form", "weighted-gpa", "revision-list", "responsive-grid"].includes(lesson));
    if (source.assessment && typeof source.assessment === "object") {
      const { coursework, weight, target } = source.assessment;
      if ([coursework, weight, target].every(value => typeof value === "number" && value >= 0 && value <= 100) && weight < 100) {
        state.assessment = { coursework, weight, target };
      }
    }
    state.selectedExam = exams.includes(source.selectedExam) ? source.selectedExam : "WAEC";
    for (const exam of exams) {
      if (source.exams?.[exam]) state.exams[exam] = normalizeExam(exam, source.exams[exam]);
    }
    state.university = normalizeUniversity(source.university);
    Object.assign(state, normalizeSpace(source));
    if (source.version === 4) state.spaces = { [otherMode(state.mode)]: normalizeSpace(source.spaces?.[otherMode(state.mode)]) };
    else separateSpaces(state);
    return state;
  }

  function normalizeExam(exam, input) {
    const seen = new Set();
    const subjects = shortList(input.subjects, exam === "JAMB" ? 4 : 12).flatMap(subject => {
      const name = clean(subject?.name, 55);
      const key = name.toLowerCase();
      if (!name || seen.has(key)) return [];
      seen.add(key);
      return [{
        name, topic: clean(subject.topic, 60),
        score: Number.isInteger(subject.score) && subject.score >= 0 && subject.score <= 100 ? subject.score : null,
        confidence: Math.max(1, Math.min(5, Number(subject.confidence) || 3))
      }];
    });
    const maximum = exam === "JAMB" ? 400 : 100;
    return {
      date: validDate(input.date) ? input.date : "",
      target: Number.isInteger(input.target) && input.target >= 0 && input.target <= maximum ? input.target : null,
      subjects
    };
  }

  function schoolSubjects(input) {
    const seen = new Set();
    return shortList(input, 20).flatMap(subject => {
      const name = clean(subject?.name, 55);
      const key = name.toLocaleLowerCase();
      if (!name || seen.has(key) || typeof subject.score !== "number" || !Number.isFinite(subject.score) || subject.score < 0 || subject.score > 100) return [];
      seen.add(key);
      const parts = [subject.ca, subject.exam].every(n => typeof n === "number" && Number.isFinite(n) && n >= 0) && Math.abs(subject.ca + subject.exam - subject.score) < 0.05 ? { ca: subject.ca, exam: subject.exam } : {};
      return [{ name, score: subject.score, ...parts }];
    });
  }

  function schoolSummary(terms) {
    const latest = terms.at(-1);
    const previous = terms.at(-2);
    const mean = term => term?.subjects.length ? term.subjects.reduce((sum, subject) => sum + subject.score, 0) / term.subjects.length : null;
    const average = mean(latest);
    const before = mean(previous);
    return { average, change: average === null || before === null ? null : average - before,
      subjects: [...(latest?.subjects || [])].sort((a, b) => b.score - a.score),
      history: terms.map(term => ({ id: term.id, name: term.name, average: mean(term) })) };
  }

  function examInsights(plan, exam) {
    const marks = plan.subjects.filter(subject => subject.score !== null);
    const total = marks.reduce((sum, subject) => sum + subject.score, 0);
    const mean = marks.length ? total / marks.length : null;
    const subjects = new Set(plan.subjects.map(s => s.name.trim().toLowerCase().replace(/^(use of english|english language)$/, "english")));
    const fullMock = exam === "JAMB" && subjects.has("english") && subjects.size === 4 && marks.length === 4;
    const order = [...plan.subjects].sort((a, b) => (a.score ?? a.confidence * 20) - (b.score ?? b.confidence * 20));
    return { total, mean, fullMock, marks, order };
  }

  function summarize(courses, points) {
    let units = 0;
    let gradePoints = 0;
    for (const course of courses) {
      units += course.units;
      gradePoints += course.units * points[course.grade];
    }
    return { units, gradePoints, gpa: units ? gradePoints / units : null };
  }

  function eligibleCourses(terms, replace) {
    const courses = terms.flatMap(term => term.courses);
    if (!replace) return courses;

    const latest = new Map();
    const uncoded = [];
    for (const course of courses) {
      if (course.code) latest.set(course.code, course);
      else uncoded.push(course);
    }
    return uncoded.concat([...latest.values()]);
  }

  function timeline(state) {
    return state.semesters.map((term, i) => ({
      name: term.name, id: term.id, semester: summarize(term.courses, state.points),
      cumulative: summarize(eligibleCourses(state.semesters.slice(0, i + 1), state.replace), state.points)
    }));
  }

  function overall(state) {
    return summarize(eligibleCourses(state.semesters, state.replace), state.points);
  }

  function subjectInsights(state) {
    const groups = new Map();
    for (const course of eligibleCourses(state.semesters, state.replace)) {
      if (!course.subject) continue;
      const key = course.subject.toLocaleLowerCase();
      if (!groups.has(key)) groups.set(key, { subject: course.subject, courses: [] });
      groups.get(key).courses.push(course);
    }
    return [...groups.values()].map(group => {
      const included = new Set(group.courses);
      const termGpas = state.semesters.map(term => summarize(term.courses.filter(course => included.has(course)), state.points).gpa)
        .filter(gpa => gpa !== null);
      const grades = {};
      for (const course of group.courses) grades[course.grade] = (grades[course.grade] ?? 0) + 1;
      return { subject: group.subject, grades, termGpas, count: group.courses.length, ...summarize(group.courses, state.points) };
    }).sort((a, b) => b.gpa - a.gpa || collator.compare(a.subject, b.subject));
  }

  function forecast(current, futureUnits, target, futureGpa, maxGrade, minGrade = 0) {
    if (!current.units || !Number.isInteger(futureUnits) || futureUnits < 1) return null;
    const total = current.units + futureUnits;
    return {
      required: (target * total - current.gradePoints) / futureUnits,
      highest: (current.gradePoints + futureUnits * maxGrade) / total,
      projected: (current.gradePoints + futureUnits * futureGpa) / total,
      lowest: (current.gradePoints + futureUnits * minGrade) / total
    };
  }

  function assessmentScore(coursework, weight, target) {
    const fraction = weight / 100;
    return (target - coursework * fraction) / (1 - fraction);
  }

  function priorityList(state, today = localDay()) {
    return state.profiles.map(profile => {
      const days = profile.date ? daysBetween(today, profile.date) : Infinity;
      const dueSoon = days >= 0 && days <= 7;
      const last = state.attempts.find(attempt => attempt.course === profile.code);
      const lowPractice = last && last.correct / last.total < 0.6;
      const score = (dueSoon ? 13 - days : 0) + (5 - profile.confidence) * 2 + (lowPractice ? 3 : 0);
      const reasons = [];
      if (dueSoon) reasons.push(days === 0 ? "Assessment today" : "Assessment in " + days + (days === 1 ? " day" : " days"));
      if (profile.confidence <= 3) reasons.push("Confidence " + profile.confidence + "/5");
      if (lowPractice) reasons.push("Last quiz " + last.correct + "/" + last.total);
      return { ...profile, score, reasons };
    }).filter(item => item.reasons.length > 0).sort((a, b) => b.score - a.score || collator.compare(a.code, b.code));
  }

  function recordReview(state, questionId, correct, today = localDay()) {
    const item = state.mistakes.find(mistake => mistake.id === questionId);
    if (!correct) {
      if (item) {
        item.streak = 0;
        item.due = shiftDay(2, today);
      } else {
        state.mistakes.push({ id: questionId, streak: 0, due: shiftDay(2, today) });
      }
    } else if (item) {
      item.streak += 1;
      if (item.streak >= 3) state.mistakes = state.mistakes.filter(mistake => mistake !== item);
      else item.due = shiftDay(2 ** (item.streak + 1), today);
    }
  }

  /* ---------- University ---------- */
  const partNames = ["First semester", "Second semester", "Third semester"];
  const termName = term => [term.level && (/^\d/.test(term.level) ? term.level + " level" : term.level), partNames[term.part - 1], term.session].filter(Boolean).join(", ");
  const termUnits = term => term.courses.reduce((sum, course) => sum + course.units, 0);

  /* Courses failed in saved results and not passed since. A failing grade is one worth no points on the student's own scale. */
  function carryovers(state) {
    const open = new Map(), current = state.university.terms.find(term => term.id === state.university.current);
    for (const semester of state.semesters) for (const course of semester.courses) {
      if (!course.code) continue;
      if (state.points[course.grade] > 0) open.delete(course.code);
      else open.set(course.code, { code: course.code, title: course.subject, units: course.units, failed: (open.get(course.code)?.failed || 0) + 1, last: semester.name });
    }
    return [...open.values()].map(item => ({ ...item, registered: Boolean(current && !current.semester && current.courses.some(course => course.code === item.code)) }));
  }

  /* Turns a finished semester's registered courses into results, which the CGPA is worked out from. */
  function gradeTerm(state, termId, grades) {
    const term = state.university.terms.find(item => item.id === termId);
    if (!term) throw new Error("That semester was removed. Refresh and try again.");
    const courses = term.courses.map(course => courseRecord({ code: course.code, subject: course.title, units: course.units, grade: grades[course.code] })).filter(Boolean);
    if (!courses.length || courses.length !== term.courses.length) throw new Error("Choose a grade for every course.");
    const at = state.semesters.findIndex(item => item.id === term.semester), taken = new Set(state.semesters.filter((_, i) => i !== at).map(item => item.name.toLowerCase()));
    let name = termName(term).slice(0, 56); for (let n = 2; taken.has(name.toLowerCase()); n++) name = termName(term).slice(0, 52) + " (" + n + ")";
    if (at >= 0) state.semesters[at] = { ...state.semesters[at], courses };
    else { term.semester = id(); state.semesters.push({ id: term.semester, name, courses }); }
    return state.semesters.at(at);
  }

  /* Strong and weak areas by course prefix: every CSC course together, every MTH course together. */
  function courseAreas(state) {
    const areas = new Map();
    for (const course of eligibleCourses(state.semesters, state.replace)) {
      const area = /^[A-Z]+/.exec(course.code || "")?.[0]; if (!area) continue;
      if (!areas.has(area)) areas.set(area, []);
      areas.get(area).push(course);
    }
    return [...areas].map(([area, courses]) => ({ area, courses: courses.length, ...summarize(courses, state.points) })).sort((a, b) => a.gpa - b.gpa || collator.compare(a.area, b.area));
  }

  /* Hero mini calculator: rows of { grade, units } on a 5.0 or 4.0 scale using default grade points.
     Rows without a grade or with invalid units are skipped. */
  function miniGpa(rows, scale = 5) {
    const points = gradeDefaults[scale] || gradeDefaults[5];
    let total = 0, units = 0;
    for (const row of rows || []) {
      const u = Number(row?.units);
      if (!Object.hasOwn(points, row?.grade) || !Number.isInteger(u) || u < 1 || u > 12) continue;
      total += points[row.grade] * u;
      units += u;
    }
    return { gpa: units ? Math.round(total / units * 100) / 100 : null, units };
  }

  const core = {
    letters, gradeDefaults, storageKey, exams, id, clean, courseCode, localDay, shiftDay, weekStart,
    modes: MODES, otherMode, enterMode, holdings, keepFromOlder, universityLevels, courseKinds, savedKinds, savedList, courseCode, universityCourse, termName, termUnits, carryovers, gradeTerm, courseAreas,
    daysBetween, dateText, validDate, validLink, blankState, normalizeState, courseRecord, questionRecord,
    summarize, eligibleCourses, timeline, overall, subjectInsights, forecast, assessmentScore, priorityList, recordReview, normalizeExam, examInsights, schoolSubjects, schoolSummary, miniGpa
  };

  if (typeof module !== "undefined" && module.exports) module.exports = core;
  else root.GradePathCore = core;
})(globalThis);
