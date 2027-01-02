/* One list of GradePath's pages: the page id used in the app, its web address, and the title and
   description used for that page's own HTML file (search engines and link previews). A page with a mode
   belongs to University or Secondary only, and opening its address switches to that one.
   noindex: kept out of search engines and the sitemap, because the page is someone's own records, a sign-in, or not open yet.
   Used by app.js (browser), scripts/pages.mjs (the build and server.mjs) and tests. */
(function (root) {
  "use strict";
  const home = { path: "/", title: "GradePath: free JAMB, WAEC and NECO practice, CGPA calculator", description: "Free JAMB, WAEC, NECO and BECE practice with every answer explained, plus study notes, a study calendar and a CGPA calculator. No account needed to start." };
  const routes = [
    { page: "overview", path: "/workspace", noindex: true, title: "Your study workspace", description: "Your GPA, upcoming exams, study tasks and streak in one place." },
    { page: "courses", mode: "university", path: "/my-courses", noindex: true, title: "University course registration, timetable and assignments", description: "Keep your semesters, courses, credit units, carryovers, timetable and assignments in one place, whichever university you attend." },
    { page: "grades", mode: "university", path: "/cgpa-calculator", title: "CGPA calculator for Nigerian universities", description: "Work out your GPA and CGPA on a 5.0 or 4.0 scale, preview a semester before you save it, and see the average you need to reach your target class. Free." },
    { page: "school", mode: "secondary", path: "/school-results", noindex: true, title: "Secondary school results tracker (JSS 1–SS 3)", description: "Record term results, set targets and see your strongest and weakest subjects." },
    { page: "exams", mode: "secondary", path: "/exam-prep", title: "WAEC, NECO, JAMB and BECE exam preparation", description: "Choose WAEC, NECO, JAMB or BECE, plan your subjects, record mock scores and practise original questions with answers explained. Free, no account needed." },
    { page: "projects", mode: "university", path: "/final-year-projects", title: "Final year project ideas and planner", description: "Browse 50 final year project ideas in web, AI, data, IoT, fintech, health and engineering, then plan your own project with milestones. Free for students." },
    { page: "study", path: "/study-room", noindex: true, title: "Study Room: plan your revision", description: "Course priorities, weekly study tasks, notes and materials in one study room." },
    { page: "calendar", path: "/study-calendar", noindex: true, title: "Study calendar", description: "See assessments, exams and revision sessions on one calendar." },
    { page: "cbt", path: "/jamb-cbt", title: "Free JAMB CBT mock exam, scored out of 400", description: "Sit a free JAMB-style CBT mock: four subjects, a two-hour timer, a question grid and a score out of 400. Or practise 1 to 4 subjects with answers explained." },
    { page: "waec", path: "/waec-practice", title: "WAEC practice: mocks, theory marking and syllabus", description: "Practise for WASSCE by subject, topic and paper: mocks that follow the WAEC syllabus, theory marking, and what to study next." },
    { page: "library", path: "/question-library", title: "JAMB, WAEC and NECO question library", description: "Browse original JAMB, WAEC and NECO style practice questions by exam, year, subject and topic, and see which topics come up most in the sample papers." },
    { page: "practice", path: "/practice", title: "Practice questions and mistake review", description: "Practise WAEC, NECO, JAMB and BECE style questions in timed sets with explanations. The questions you get wrong come back for review until you know them." },
    { page: "coding", path: "/ai-testing-lab", title: "AI Testing Lab: find bugs in AI-written code", description: "Learn software testing by catching real bugs in code an AI wrote. Each mission gives you a specification and the code, and you write the tests. No coding needed." },
    { page: "tutor", path: "/study-pal", noindex: true, title: "AI Study Pal", description: "An AI study partner that explains topics from your own notes and shows its sources." },
    { page: "topics", path: "/study-notes", title: "JAMB study notes by subject and topic", description: "Free JAMB revision notes: a summary of each syllabus topic with definitions, laws, formulas and points to know by heart, plus a cram sheet for the last week." },
    { page: "roadmap", mode: "university", path: "/course-roadmap", title: "Computing course roadmap by level and semester", description: "See the courses, units and training the NUC and the University of Ibadan publish for computing degrees, and track which ones you have passed and what comes next." },
    { page: "past", mode: "university", path: "/past-questions", noindex: true, title: "University past questions", description: "Add past papers from your own department and see which topics and questions come back, with the years and how strong the evidence is." },
    { page: "solver", path: "/problem-solver", title: "Step-by-step maths problem solver", description: "Solve equations, simultaneous equations, differentiation, integration, averages, number bases and matrices, with the reason for each step and a checked answer." },
    { page: "diagrams", path: "/diagrams", title: "Flowchart, mind map and diagram maker for students", description: "Turn a short outline into a flowchart, mind map, cycle or system diagram. Zoom, step through each part, then save it or download it as a picture. Free to use." },
    { page: "illustrations", path: "/illustrations", title: "Interactive science and maths illustrations", description: "Move the controls and press the parts: projectile motion, circuits, lenses, cells, the heart, derivatives, integrals, linked lists, trees and CPU scheduling." },
    { page: "saved", path: "/saved", noindex: true, title: "Saved items", description: "The study notes, diagrams, worked solutions and questions you have saved in GradePath, with your own notes on each one, ready to open again." },
    { page: "history", path: "/nigerian-history", title: "Nigerian history: kingdoms, peoples, events", description: "Read Nigerian history from Nok to the Fourth Republic, with sources, maps, a timeline and exam-style questions. Stories are drafts until a historian reviews them." },
    { page: "formulas", path: "/formulas", title: "Physics, chemistry and maths formula library", description: "Look up physics, chemistry, maths and engineering formulas with symbols, units and worked examples, then use the step-by-step calculators. Free to use." },
    { page: "schools", path: "/for-schools", title: "Offline CBT mock exams for schools", description: "Run JAMB-style CBT mocks on your school's own Wi-Fi with no internet during the exam, and get results the same day. School Box is opening to schools soon." },
    { page: "download", path: "/download", title: "Download the apps for Windows and Android", description: "Get GradePath Student for Windows or the Android app free, and study with no internet. School Box, the exam server for schools, needs a code from GradePath." },
    { page: "parents", path: "/parents", noindex: true, title: "Parents: your children's school progress", description: "See the results, report cards and notices your child's school shares with you on GradePath." },
    { page: "myschool", path: "/my-school", noindex: true, title: "My school: timetable, assignments and results", description: "See your class timetable, hand in assignments and view the results your school has published." },
    { page: "apply", path: "/apply", noindex: true, title: "Apply to a school", description: "Apply for a school place online, send documents and check the decision with your application code." },
    { page: "centres", path: "/cbt-centres", noindex: true, title: "CBT centres: bookings, labs and exam delivery", description: "Run a computer-based test centre: labs, sessions, candidate bookings, invigilators, live exams and results." },
    { page: "exam", path: "/exam-hall", noindex: true, title: "Exam hall", description: "Book a seat at a CBT centre and sit your exam with your exam code." },
    { page: "account", path: "/account", noindex: true, title: "Your GradePath account", description: "Sign in to sync your study data across devices." }
  ];
  /* Public demo dashboards: their own page (demo.html) with sample data, outside the app's menu. */
  const demos = [
    { path: "/demo/student", noindex: true, title: "Student dashboard demo", description: "See a GradePath student dashboard filled in with sample CGPA, JAMB mocks, revision tasks and exam dates. No sign-in needed." },
    { path: "/demo/parent", noindex: true, title: "Parent dashboard demo", description: "See what a parent sees on GradePath: report cards, attendance, notices, targets and what the school shares. Sample data, no sign-in needed." }
  ];
  const api = { home, routes, demos, pathFor: page => routes.find(r => r.page === page)?.path || "/", modeFor: page => routes.find(r => r.page === page)?.mode || null, pageFor: path => routes.find(r => r.path === String(path).replace(/\/+$/, ""))?.page || null };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GradePathRoutes = api;
})(globalThis);
