/* One list of GradePath's pages: the page id used in the app, its web address, and the title and
   description used for that page's own HTML file (search engines and link previews). A page with a mode
   belongs to University or Secondary only, and opening its address switches to that one.
   Used by app.js (browser), scripts/build.mjs, server.mjs and tests. */
(function (root) {
  "use strict";
  const routes = [
    { page: "overview", path: "/workspace", title: "Your study workspace", description: "Your GPA, upcoming exams, study tasks and streak in one place." },
    { page: "courses", mode: "university", path: "/my-courses", title: "University course registration, timetable and assignments", description: "Keep your semesters, courses, credit units, carryovers, timetable and assignments in one place, whichever university you attend." },
    { page: "grades", mode: "university", path: "/cgpa-calculator", title: "CGPA Calculator for Nigerian Universities (5.0 and 4.0)", description: "Calculate your GPA and CGPA on 5.0 or 4.0 scales, plan grades for your target class and see what you need next semester. Free, no signup." },
    { page: "school", mode: "secondary", path: "/school-results", title: "Secondary school results tracker (JSS 1–SS 3)", description: "Record term results, set targets and see your strongest and weakest subjects." },
    { page: "exams", mode: "secondary", path: "/exam-prep", title: "WAEC, NECO, JAMB and BECE exam preparation", description: "Plan subjects, record mock scores and practise for WAEC, NECO, JAMB and BECE." },
    { page: "projects", mode: "university", path: "/final-year-projects", title: "Final year project ideas and planner", description: "50 final year project ideas in web, AI, data, IoT, fintech, health and engineering, with a milestone planner." },
    { page: "study", path: "/study-room", title: "Study Room: plan your revision", description: "Course priorities, weekly study tasks, notes and materials in one study room." },
    { page: "calendar", path: "/study-calendar", title: "Study calendar", description: "See assessments, exams and revision sessions on one calendar." },
    { page: "cbt", path: "/jamb-cbt", title: "Free JAMB CBT mock: practise the real exam layout", description: "Four subjects, two hours, question grid, calculator and keyboard shortcuts, with a score out of 400." },
    { page: "library", path: "/question-library", title: "JAMB, WAEC and NECO question library", description: "Browse practice questions by exam, year, subject and topic, and see which topics come up most." },
    { page: "practice", path: "/practice", title: "Practice questions and mistake review", description: "Timed practice sets with explanations, plus spaced review of the questions you got wrong." },
    { page: "coding", path: "/ai-testing-lab", title: "AI Testing Lab: find the bugs in AI-written software", description: "Learn software testing by catching real bugs in code written by AI. No coding needed." },
    { page: "tutor", path: "/study-pal", title: "AI Study Pal", description: "An AI study partner that explains topics from your own notes and shows its sources." },
    { page: "topics", path: "/study-notes", title: "JAMB study notes: summaries, definitions and formulas by topic", description: "Free revision notes for JAMB subjects: a summary of each syllabus topic with definitions, laws, formulas and points to know by heart." },
    { page: "history", path: "/nigerian-history", title: "Nigerian History: kingdoms, peoples and events", description: "Source-cited Nigerian history with study notes, maps, timelines and exam-style questions, from Nok to the Fourth Republic." },
    { page: "formulas", path: "/formulas", title: "Formula library with step-by-step calculators", description: "Physics, chemistry, maths and engineering formulas with symbols, units, worked examples and calculators." },
    { page: "schools", path: "/for-schools", title: "GradePath for schools: offline CBT mock days", description: "Run JAMB-style CBT mocks on your school's own network, no internet needed." },
    { page: "download", path: "/download", title: "Download GradePath for Windows", description: "GradePath Student is free for anyone. School Box, the exam server for schools, opens with a code from GradePath." },
    { page: "parents", path: "/parents", title: "Parents: your children's school progress", description: "See the results, report cards and notices your child's school shares with you on GradePath." },
    { page: "myschool", path: "/my-school", title: "My school: timetable, assignments and results", description: "See your class timetable, hand in assignments and view the results your school has published." },
    { page: "apply", path: "/apply", title: "Apply to a school", description: "Apply for a school place online, send documents and check the decision with your application code." },
    { page: "centres", path: "/cbt-centres", title: "CBT centres: bookings, labs and exam delivery", description: "Run a computer-based test centre: labs, sessions, candidate bookings, invigilators, live exams and results." },
    { page: "exam", path: "/exam-hall", title: "Exam hall", description: "Book a seat at a CBT centre and sit your exam with your exam code." },
    { page: "account", path: "/account", title: "Your GradePath account", description: "Sign in to sync your study data across devices." }
  ];
  /* Public demo dashboards: their own page (demo.html) with sample data, outside the app's menu. */
  const demos = [
    { path: "/demo/student", title: "Student dashboard demo", description: "See a GradePath student dashboard filled in with sample CGPA, JAMB mocks, revision tasks and exam dates. No sign-in needed." },
    { path: "/demo/parent", title: "Parent dashboard demo", description: "See what a parent sees on GradePath: report cards, attendance, notices, targets and what the school shares. Sample data, no sign-in needed." }
  ];
  const api = { routes, demos, pathFor: page => routes.find(r => r.page === page)?.path || "/", modeFor: page => routes.find(r => r.page === page)?.mode || null, pageFor: path => routes.find(r => r.path === String(path).replace(/\/+$/, ""))?.page || null };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GradePathRoutes = api;
})(globalThis);
