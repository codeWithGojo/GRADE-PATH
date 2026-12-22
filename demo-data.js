/* Sample data for the public demo dashboards (/demo/student and /demo/parent). Every person and school here is made up.
   Dates are worked out from today, so the demo never looks out of date. Totals, averages and CGPA are calculated in
   demo.js from these raw marks with the same functions the real workspace uses, so the numbers always add up. */
(function (root) {
  "use strict";
  const C = root.GradePathCore || require("./core.js");

  /* West African grades, the same bands a school starts with on GradePath (server/results-calc.mjs). */
  const BANDS = [["A1", 75, "Excellent"], ["B2", 70, "Very good"], ["B3", 65, "Good"], ["C4", 60, "Credit"], ["C5", 55, "Credit"], ["C6", 50, "Credit"], ["D7", 45, "Pass"], ["E8", 40, "Pass"], ["F9", 0, "Fail"]];
  const gradeFor = total => { const [grade, , remark] = BANDS.find(([, least]) => total >= least); return { grade, remark }; };
  const mean = list => list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : null;

  function build(today = C.localDay()) {
    const day = offset => C.shiftDay(offset, today);
    const weekday = date => new Date(date + "T12:00:00").getDay();
    /* School things never fall on a weekend: move forward to Monday, or back to Friday. */
    const schoolDay = (offset, step = 1) => { let n = offset; while ([0, 6].includes(weekday(day(n)))) n += step; return day(n); };
    const lastSchoolDays = count => { const days = []; for (let n = -1; days.length < count; n--) if (![0, 6].includes(weekday(day(n)))) days.unshift(day(n)); return days; };
    const attendance = (present, absent, late, marks) => ({ present, absent, late, recent: lastSchoolDays(10).map((date, i) => ({ date, status: marks[i]?.status || "present", note: marks[i]?.note || "" })) });
    /* [subject, continuous assessment /40, exam /60, class average] */
    const report = (term, opened, position, classSize, attended, comments, rows) => {
      const subjects = rows.map(([name, ca, exam, classAverage]) => ({ name, ca, exam, total: ca + exam, classAverage, ...gradeFor(ca + exam) }));
      return { term, publishedOn: opened, position, classSize, attended, ...comments, subjects, average: mean(subjects.map(s => s.total)) };
    };
    const [year, month] = today.split("-").map(Number), start = month >= 9 ? year : year - 1;
    const session = start + "/" + (start + 1), previous = (start - 1) + "/" + start;

    const amakaReports = [
      report("First term " + session, schoolDay(-38, -1), 6, 38, [62, 64], { teacher: "Amaka works steadily and asks good questions. Further Mathematics needs regular practice before the mock WAEC.", principal: "A strong result. Keep it up." }, [
        ["English Language", 28, 41, 61], ["Mathematics", 30, 44, 58], ["Physics", 29, 43, 55], ["Chemistry", 32, 46, 57], ["Biology", 33, 45, 63],
        ["Further Mathematics", 21, 31, 49], ["Geography", 27, 40, 60], ["Civic Education", 34, 47, 68], ["Data Processing", 33, 48, 66]]),
      report("Third term " + previous, schoolDay(-128, -1), 9, 40, [58, 62], { teacher: "A good term. Aim for more practice in Further Mathematics.", principal: "Good progress." }, [
        ["English Language", 26, 39, 60], ["Mathematics", 28, 41, 57], ["Physics", 26, 39, 54], ["Chemistry", 30, 43, 56], ["Biology", 31, 44, 62],
        ["Further Mathematics", 22, 34, 50], ["Geography", 26, 38, 59], ["Civic Education", 32, 45, 67], ["Data Processing", 31, 46, 65]])
    ];
    const chidiReports = [
      report("First term " + session, schoolDay(-38, -1), 14, 42, [60, 64], { teacher: "Chidi is cheerful and takes part in class. He should read every day to improve his English.", principal: "Satisfactory. More effort in English." }, [
        ["English Studies", 21, 31, 59], ["Mathematics", 29, 42, 56], ["Basic Science", 27, 40, 60], ["Basic Technology", 28, 41, 58], ["Social Studies", 27, 38, 62],
        ["Civic Education", 28, 39, 64], ["Business Studies", 26, 37, 57], ["Igbo Language", 31, 44, 65], ["Computer Studies", 32, 45, 66]]),
      report("Third term " + previous, schoolDay(-128, -1), 17, 41, [59, 62], { teacher: "Chidi has settled well. Reading at home will help.", principal: "Good effort." }, [
        ["English Studies", 22, 33, 58], ["Mathematics", 26, 39, 55], ["Basic Science", 25, 38, 59], ["Basic Technology", 27, 38, 57], ["Social Studies", 25, 37, 61],
        ["Civic Education", 27, 37, 63], ["Business Studies", 24, 36, 56], ["Igbo Language", 30, 42, 64], ["Computer Studies", 30, 43, 65]])
    ];

    /* JAMB mocks: four subjects, each out of 100. Shared by Amaka's own dashboard and her parent's. */
    const mocks = [[-63, 55, 47, 54, 58], [-42, 58, 51, 57, 65], [-28, 61, 54, 62, 69], [-12, 64, 58, 66, 70]]
      .map(([offset, english, maths, physics, chemistry]) => ({ date: schoolDay(offset, -1), subjects: [["Use of English", english], ["Mathematics", maths], ["Physics", physics], ["Chemistry", chemistry]], total: english + maths + physics + chemistry }));

    const school = "Brightwater College, Enugu";
    const children = [
      { id: "amaka", name: "Amaka Okafor", first: "Amaka", className: "SS 3 Science A", school, admission: "BWC/21/0147", linkedOn: day(-96), reports: amakaReports,
        history: [["SS 2, 2nd term", 65.4], ["SS 2, 3rd term", null], ["SS 3, 1st term", null]], averageTarget: 75,
        attendance: attendance(21, 1, 1, { 3: { status: "late", note: "Arrived 8:25" }, 6: { status: "absent", note: "Clinic visit. Note received." } }),
        mocks, mockTarget: 280,
        focus: "Further Mathematics is the one subject that dropped, from 56 to 52. Her teacher suggests regular practice before the mock WAEC.",
        upcoming: [
          { date: schoolDay(6), title: "Mathematics CA test", detail: "Integration and probability", kind: "Test" }, { date: schoolDay(13), title: "JAMB mock 5", detail: "School CBT room, 9:00 am", kind: "Mock" },
          { date: schoolDay(27), title: "Mock WAEC begins", detail: "Two weeks, all nine subjects", kind: "Exam" }, { date: day(74), title: "JAMB UTME", detail: "Planning date. Confirm on the JAMB slip.", kind: "Exam" }] },
      { id: "chidi", name: "Chidi Okafor", first: "Chidi", className: "JSS 2 Blue", school, admission: "BWC/25/0312", linkedOn: day(-96), reports: chidiReports,
        history: [["JSS 1, 2nd term", 61.8], ["JSS 1, 3rd term", null], ["JSS 2, 1st term", null]], averageTarget: 70,
        attendance: attendance(22, 1, 0, { 1: { status: "absent", note: "No note yet" } }), mocks: null, mockTarget: null,
        focus: "English Studies is Chidi's lowest mark, at 52, and below the class average of 59. His teacher suggests reading every day.",
        upcoming: [
          { date: schoolDay(4), title: "Basic Science project due", detail: "Model of a simple circuit", kind: "Work" }, { date: schoolDay(8), title: "English Studies CA test", detail: "Comprehension and summary", kind: "Test" },
          { date: schoolDay(41), title: "Second term exams begin", detail: "Timetable to follow from the school", kind: "Exam" }] }
    ];
    const notices = [
      { date: schoolDay(-1, -1), title: "Parent–teacher meeting", body: "Friday's meeting is in the school hall from 10:00 am. Class teachers will be available until 1:00 pm.", from: "Whole school", important: true, unread: true },
      { date: schoolDay(-3, -1), title: "Mock WAEC timetable is ready", body: "The timetable has been shared with SS 3 students. Please make sure your child arrives by 7:45 am on exam days.", from: "SS 3", child: "amaka", unread: true },
      { date: schoolDay(-3, -1), title: "Reading club for JSS 2", body: "Reading club is on Tuesdays and Thursdays after school. Every JSS 2 student is welcome.", from: "JSS 2", child: "chidi", unread: true },
      { date: schoolDay(-38, -1), title: "First term report cards are ready", body: "You can read and print them on this page.", from: "Whole school" }
    ];

    /* ---------- university student ---------- */
    const course = (code, title, units, grade) => ({ code, title, units, grade });
    const university = {
      id: "university", name: "Tobi Adeyemi", first: "Tobi", place: "Computer Science · 200 level, second semester", scale: 5, target: 4.5, targetName: "First Class", remaining: 78, thisSemester: 18,
      semesters: [
        { name: "100L, 1st semester", courses: [course("MTH 101", "Elementary Mathematics I", 3, "B"), course("PHY 101", "General Physics I", 3, "C"), course("CHM 101", "General Chemistry I", 3, "B"), course("COS 101", "Introduction to Computing", 3, "A"), course("GST 111", "Communication in English", 2, "A"), course("PHY 107", "Physics Practical I", 1, "A")] },
        { name: "100L, 2nd semester", courses: [course("MTH 102", "Elementary Mathematics II", 3, "B"), course("PHY 102", "General Physics II", 3, "B"), course("COS 102", "Problem Solving", 3, "A"), course("STA 111", "Descriptive Statistics", 3, "C"), course("GST 112", "Nigerian Peoples and Culture", 2, "B"), course("PHY 108", "Physics Practical II", 1, "A")] },
        { name: "200L, 1st semester", courses: [course("COS 201", "Computer Programming I", 3, "A"), course("MTH 201", "Mathematical Methods", 2, "B"), course("CSC 203", "Discrete Structures", 2, "A"), course("SEN 201", "Software Engineering", 2, "B"), course("IFT 211", "Digital Logic Design", 2, "B"), course("ENT 211", "Entrepreneurship", 2, "A")] }
      ],
      minutes: [95, 180],
      tasks: [
        { date: today, title: "MTH 202: second-order differential equations", minutes: 45, why: "Test in 5 days · confidence 2/5" },
        { date: today, title: "COS 202: redo last week's recursion exercises", minutes: 30, why: "Last quiz 5/10" },
        { date: day(1), title: "IFT 212: summarise cache memory notes", minutes: 40, why: "Confidence 3/5" },
        { date: day(2), title: "GST 212: past questions, set 2", minutes: 25, why: "Keep a strong course fresh" }],
      practice: [["COS 202", "Recursion", 5, 10, -1], ["MTH 202", "First-order equations", 7, 10, -3], ["IFT 212", "Number systems", 9, 10, -5], ["GST 212", "Logic and argument", 8, 10, -8]].map(([subject, topic, correct, total, n]) => ({ subject, topic, correct, total, date: day(n) })),
      upcoming: [
        { date: day(5), title: "MTH 202 test", detail: "Differential equations · 20% of the course", kind: "Test" }, { date: day(11), title: "COS 202 assignment", detail: "Linked list program", kind: "Work" }, { date: day(39), title: "Second semester exams", detail: "First paper: GST 212", kind: "Exam" }],
      next: { title: "Revise second-order differential equations", why: "Your MTH 202 test is in 5 days and you rated this topic 2 out of 5.", action: "Practise now", href: "/practice" },
      actions: [["Review 4 questions you got wrong", "Three are on recursion.", "/practice"], ["Plan revision for the IFT 212 exam", "You have no sessions for it next week.", "/study-calendar"], ["Look up a formula", "Symbols, units and worked examples.", "/formulas"]]
    };
    const secondary = {
      id: "secondary", name: "Amaka Okafor", first: "Amaka", place: "SS 3 Science · " + school, report: amakaReports[0], previousReport: amakaReports[1], averageTarget: 75, mocks, mockTarget: 280, minutes: [140, 240],
      tasks: [
        { date: today, title: "Further Mathematics: binomial expansion", minutes: 45, why: "Lowest subject last term" },
        { date: today, title: "Mathematics: probability, 20 questions", minutes: 30, why: "CA test in " + C.daysBetween(today, schoolDay(6)) + " days" },
        { date: day(1), title: "Physics: electromagnetic induction", minutes: 40, why: "Confidence 2/5" },
        { date: day(2), title: "Use of English: comprehension passage", minutes: 25, why: "Mock score 64" }],
      practice: [["Mathematics", "Probability", 11, 20, -1], ["Chemistry", "Electrolysis", 16, 20, -2], ["Biology", "Genetics", 17, 20, -4], ["Physics", "Waves", 13, 20, -5]].map(([subject, topic, correct, total, n]) => ({ subject, topic, correct, total, date: day(n) })),
      upcoming: children[0].upcoming,
      next: { title: "Practise probability in Mathematics", why: "It's your lowest JAMB subject at 58, and your CA test covers it.", action: "Practise now", href: "/practice" },
      actions: [["Sit your next JAMB mock", "Four subjects, two hours, scored out of 400.", "/jamb-cbt"], ["Review 9 Mathematics questions you got wrong", "Spaced review brings them back until they stick.", "/practice"], ["See which topics come up most", "Browse the question library by topic.", "/question-library"]]
    };
    /* The two latest averages in each child's history come from the report cards. */
    for (const child of children) { child.history = child.history.map(([label, value], i) => ({ label, value: value ?? child.reports[2 - i].average })); }
    secondary.history = children[0].history;
    return { today, session, parent: { name: "Mrs Ngozi Okafor", children, notices }, university, secondary };
  }

  const api = { build, gradeFor, mean };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GradePathDemoData = api;
})(globalThis);
