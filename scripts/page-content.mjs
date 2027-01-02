/* The reading part of each public page, written into its HTML by the build (build.mjs) and the local server (server.mjs).
   Most of the app is drawn by scripts, so without this a search engine sees nearly the same empty page at every address.
   Everyone sees the same text: it sits at the end of the page's own section. It is made from the app's own records, so it
   can't say anything the app doesn't. School Box doesn't use it. */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import Routes from "../routes.js";
import { buildIndex, buildNotes } from "./notes.mjs";
import { packFile as waecPack } from "./waec/pack.mjs";

const SOURCES = ["core.js", "learn-core.js", "learn-content.js", "history-study.js", "history-extra.js", "history-peoples.js", "history-modern.js", "formulas-more.js",
  "project-ideas.js", "ai-lab.js", "illustrations.js", "course-catalogue.js", "solver-core.js", "diagram-core.js", "bank.js", "bank-jamb.js", "bank-content.js"];
/* The browser files put their records on the global object; here they get one of their own. */
let loaded;
function records() {
  if (!loaded) {
    loaded = vm.createContext({ Intl, structuredClone, crypto });
    for (const file of SOURCES) vm.runInContext(readFileSync(new URL("../" + file, import.meta.url), "utf8"), loaded, { filename: file });
  }
  return loaded;
}

const esc = value => String(value).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const p = text => `<p>${esc(text)}</p>`;
const named = (name, text) => `<li><strong>${esc(name)}</strong>${text ? " " + esc(text) : ""}</li>`;
const list = items => `<ul>${items.join("")}</ul>`;
const fold = (title, body) => `<details><summary>${esc(title)}</summary>${body}</details>`;
const groupBy = (items, key) => { const groups = new Map(); for (const item of items) { const k = key(item); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(item); } return [...groups]; };
const firstSentence = text => /^.*?[.?!](?=\s|$)/.exec(text)?.[0] ?? text;
const table = (caption, head, rows) => `<div class="page-about-table"><table><caption>${esc(caption)}</caption><thead><tr>${head.map(h => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

/* Questions anyone can read before starting: plain text only, one from each topic. */
function questions(keep, most) {
  const seen = new Set(), chosen = [];
  for (const q of records().GradePathBankContent.questions) {
    const topic = q.subject + "|" + q.topic;
    if (!keep(q) || seen.has(topic) || q.passageId || q.image || !Array.isArray(q.options) || /[<$\\]/.test(q.stem + q.options.join("") + q.explanation)) continue;
    seen.add(topic); chosen.push(q);
    if (chosen.length === most) break;
  }
  return chosen;
}
const questionList = items => p("These questions are drafts until a teacher has reviewed them.") + items.map(q => fold(`${q.subject}, ${q.topic}: ${q.stem}`, `<ol type="A">${q.options.map(o => `<li>${esc(o)}</li>`).join("")}</ol>` + p(`Answer: ${"ABCDE"[q.answer]}. ${q.explanation}`))).join("");

const content = {
  grades() {
    const five = { A: 5, B: 4, C: 3, D: 2, E: 1, F: 0 }, four = { A: 4, B: 3, C: 2, D: 1, E: 0, F: 0 };
    return ["How a CGPA is worked out",
      p("Multiply each course's grade point by its credit units, add the results, then divide by the total credit units. One semester gives your GPA. All your semesters together give your CGPA.")
      + table("Grade points GradePath starts with. Change them if your school's are different.", ["Grade", "5.0 scale", "4.0 scale"], Object.keys(five).map(g => [g, five[g], four[g]]))
      + "<h3>Worked example on the 5.0 scale</h3>"
      + table("Three courses in one semester", ["Course", "Units", "Grade", "Points × units"], [["Course 1", 3, "A", "5 × 3 = 15"], ["Course 2", 2, "B", "4 × 2 = 8"], ["Course 3", 3, "C", "3 × 3 = 9"]])
      + p("Total: 32 grade points over 8 units. GPA = 32 ÷ 8 = 4.00.")
      + "<h3>Class of degree on the 5.0 scale</h3>"
      + list([named("First Class:", "4.50 and above"), named("Second Class Upper:", "3.50 to 4.49"), named("Second Class Lower:", "2.40 to 3.49"), named("Third Class:", "1.50 to 2.39"), named("Pass:", "1.00 to 1.49")])
      + p("These are the bands the calculator uses. Your university's handbook has the final word.")];
  },
  exams() {
    return ["What you can prepare for",
      list([named("WAEC and NECO:", "add the subjects you're sitting, record mock scores and see which subjects need the most work."),
        named("JAMB:", "Use of English and three other subjects, with a mock scored out of 400."),
        named("BECE:", "the junior secondary exam taken in JSS 3.")])
      + "<h3>Questions to try now</h3>" + p("Written by GradePath in the style of the exams. They are not past papers.") + questionList(questions(q => ["Mathematics", "Biology", "Economics"].includes(q.subject) && q.source?.exam !== "JAMB", 9))];
  },
  /* The syllabus only. The study facts stay out: no teacher has checked them. */
  waec() {
    const { subjects } = waecPack("index", { drafts: false });
    return [`${subjects.length} WAEC subjects: papers and topics`, p("How each subject's papers are set out, and the topics in its syllabus. WAEC's own syllabus has the final word.")
      + subjects.map(({ slug }) => { const { subject: s } = waecPack(slug, { drafts: false });
        return fold(`${s.name}${s.country === "GH" ? " (Ghana)" : ""}: ${s.topics.length} topics`, list(s.papers.map(paper => named(`Paper ${paper.paper}, ${paper.kind}:`, [paper.minutes && `${paper.minutes} minutes`, paper.marks && `${paper.marks} marks`].filter(Boolean).join(", "))))
          + "<h3>Topics</h3>" + list(s.topics.map(t => `<li>${esc(t.title)}</li>`))); }).join("")];
  },
  projects() {
    const ideas = records().GradePathProjectIdeas;
    return [`${ideas.length} final year project ideas`,
      p("Each idea says what to build and how to test it. Agree your topic with your supervisor before you start.")
      + groupBy(ideas, idea => idea[1]).map(([area, items]) => fold(`${area} (${items.length})`, list(items.map(([title, , level, , time, about]) => named(title + ".", `${about} ${level}, ${time}.`))))).join("")];
  },
  cbt() {
    return ["How the mock works",
      list([named("Subjects:", "Use of English and three others you choose."), named("Questions:", "60 in Use of English and 40 in each other subject, 180 in all. A mock is shorter where we are still writing questions."),
        named("Time:", "two hours. Your answers are saved on your device as you go."), named("Score:", "each subject is marked out of 100, for a total out of 400.")])
      + p("You can also practise 1 to 4 subjects with the answer explained after each question. This is a practice mock, not a JAMB result.")
      + "<h3>JAMB-style questions with answers</h3>" + questionList(questions(q => q.source?.exam === "JAMB", 12))];
  },
  library() {
    const all = records().GradePathBankContent.questions.filter(q => q.source?.kind === "sample" && q.source.exam);
    return ["Subjects and topics in the sample papers",
      groupBy(all, q => q.source.exam).map(([exam, items]) => `<h3>${esc(exam)}</h3>` + list(groupBy(items, q => q.subject).map(([subject, qs]) => named(subject + ":", [...new Set(qs.map(q => q.topic))].join(", "))))).join("")
      + p("The papers are GradePath's own samples, not official JAMB, WAEC or NECO papers.")
      + "<h3>From the WAEC and NECO sample papers</h3>" + questionList(questions(q => q.source?.kind === "sample" && ["WAEC", "NECO"].includes(q.source.exam), 8))];
  },
  practice() {
    const subjects = ["Physics", "Chemistry", "Principles of Accounts", "Literature in English", "Use of English", "Islamic Studies", "Physical and Health Education", "Music"];
    return ["How practice works",
      p("Choose a topic, a number of questions and a time limit. After you finish, every answer is explained. Questions you get wrong come back for review until you know them.")
      + "<h3>Questions to try now</h3>" + questionList(subjects.flatMap(subject => questions(q => q.subject === subject && !q.source?.exam, 2)))];
  },
  coding() {
    const { missions } = records().GradePathAiLab;
    return ["The missions", p("You type test values and the answer you expect. You don't write or run code.") + list(missions.map(m => named(`${m.title} (${m.level}).`, m.brief)))];
  },
  topics() {
    const { subjects } = buildIndex(), total = subjects.reduce((n, s) => n + s.topics, 0);
    return [`${total} topics in ${subjects.length} subjects`,
      p("Open a subject to see its topics. The notes are drafts until a teacher has reviewed them.")
      + subjects.map(s => fold(`${s.name}: ${s.topics} topics`, buildNotes(s.slug).sections.map(section => `<h3>${esc(section.title)}</h3>` + list(section.topics.map(t => named(t.title + ".", firstSentence(t.summary))))).join(""))).join("")];
  },
  roadmap() {
    const C = records().GradePathCourses;
    return ["Programmes and courses",
      p("Taken from the published documents named below. Where a document doesn't state something, the roadmap says so.")
      + C.list().map(({ slug, university, name }) => fold(`${name}, ${C.universities.find(u => u.id === university).name}`,
        p("Source: " + C.sources[university].name + ".") + C.programme(slug).levels.map(level => `<h3>${level.level} level</h3>` + list(level.courses.map(c => named(c.code, `${c.title}${c.units ? ` (${c.units} ${c.units === 1 ? "unit" : "units"})` : ""}`)))).join(""))).join("")];
  },
  solver() {
    const S = records().GradePathSolver;
    return ["Worked examples", p("Each answer is put back into the question and checked before it is shown.")
      + S.EXAMPLES.map(([name, text]) => { const s = S.solve(text); return fold(`${name}: ${text}`, `<ol>${s.steps.map(step => `<li><strong>${esc(step.do)}.</strong> ${esc(step.math)}<br>${esc(step.why)}</li>`).join("")}</ol>` + p("Answer: " + s.answer)); }).join("")];
  },
  diagrams() {
    const D = records().GradePathDiagrams;
    return ["Kinds of diagram and examples", p("You can make: " + Object.values(D.TYPES).join(", ").toLowerCase() + ". Start from one of these or write your own outline.")
      + D.TEMPLATES.map(t => fold(`${t.name} (${t.course}, ${D.TYPES[t.type].toLowerCase()})`, list(t.text.split("\n").filter(line => line.trim() && !line.startsWith("# ")).map(line => `<li>${esc(line.trim().replace(/\s*->\s*/, " → "))}</li>`)))).join("")];
  },
  illustrations() {
    const { list: all } = records().GradePathIllustrations;
    return [`${all.length} illustrations by subject`, groupBy(all, i => i.subject).map(([subject, items]) => `<h3>${esc(subject)}</h3>` + items.map(i => fold(i.title, p(i.intro) + list(i.parts.map(part => named(part.name + ":", part.does))))).join("")).join("")];
  },
  history() {
    const { eras, stories } = records().GradePathLearn.history;
    return [`${stories.length} stories from Nigerian history`, p("Every story is a draft until a historian has reviewed it. Open one above for its sources, notes and questions.")
      + eras.map(era => { const items = stories.filter(s => s.era === era.id); return items.length ? fold(`${era.label}, ${era.span} (${items.length})`, items.map(s => `<h3>${esc(s.title)}</h3><p class="help">${esc(s.period)}</p>` + p(s.summary)).join("")) : ""; }).join("")];
  },
  formulas() {
    const { levels, topics } = records().GradePathLearn.engineering;
    return [`${topics.length} formulas with symbols and units`, p("Each has a worked example and a practice question in the calculators. They are drafts until a teacher has reviewed them.")
      + groupBy(topics, t => levels[t.level] + ": " + t.discipline).map(([group, items]) => fold(`${group} (${items.length})`, items.map(t => `<h3>${esc(t.principle)}: ${esc(t.title)}</h3><p><strong>${esc(t.display)}</strong></p>` + p(t.explanation) + list(t.symbols.map(s => named(s.symbol + ":", s.name + (s.unit ? `, in ${s.unit}` : ""))))).join(""))).join("")];
  }
};

/* Real links between the public pages: the app's own menu uses "#" addresses, which a search engine doesn't follow. */
const RELATED = {
  grades: ["roadmap", "projects", "solver"], waec: ["exams", "practice", "topics", "library"], exams: ["waec", "cbt", "library", "topics", "practice"], projects: ["coding", "grades", "roadmap"], cbt: ["exams", "topics", "library", "practice"],
  library: ["cbt", "practice", "topics", "schools"], practice: ["exams", "cbt", "library", "topics"], coding: ["projects", "roadmap", "illustrations"], topics: ["cbt", "formulas", "illustrations", "history"],
  roadmap: ["grades", "projects", "diagrams"], solver: ["formulas", "illustrations", "topics"], diagrams: ["illustrations", "topics", "history"], illustrations: ["topics", "formulas", "diagrams"],
  history: ["topics", "diagrams", "practice"], formulas: ["solver", "topics", "illustrations"], schools: ["download", "cbt", "library"], download: ["schools", "cbt", "topics"]
};

/* A public page's reading part, or "" for a page kept out of search. */
export function contentFor(route) {
  if (!route.page || route.noindex) return "";
  const [heading, body] = content[route.page]?.() ?? [], related = RELATED[route.page].map(page => Routes.routes.find(r => r.page === page));
  const id = "about-" + route.page;
  return `\n          <section class="card page-about" aria-labelledby="${id}">` + (heading ? `<h2 id="${id}">${esc(heading)}</h2>${body}<h3>Related pages</h3>` : `<h2 id="${id}">Related pages</h2>`)
    + list(related.map(r => `<li><a href="${r.path}">${esc(r.title)}</a></li>`)) + "</section>\n        ";
}
