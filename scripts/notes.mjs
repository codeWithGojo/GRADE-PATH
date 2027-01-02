/* Study notes: notes/<subject>.txt → one JSON file per subject at /notes/<subject>.json, plus /notes/index.json.
   The text files are written by hand, one line per point, so a teacher can correct them without touching code:
     @ Subject      ## Part of the syllabus      # Topic (must be a topic in GradePath-Question-Bank/topics/)
     plain text = summary    = Term: meaning    ! Law: statement    $ Name: formula    * must remember    ~ Date: event    ? common mistake
   Longer notes can also use (a field appears in the JSON only when it is used):
     > Heading: explanation    % Worked example | step | step = answer    ^ Table title | column | column    | cell | cell (rows of the table above)
     q Question => answer      [ Further reading                         & id of an illustration in illustrations.js
   notes/courses/<code>.txt is the same, for one university course. Its topics are its own, and line 2 says where the outline came from:
     @ CSC 301 Data Structures      @@ CSC 301 | source of the outline | who takes it */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url)), folder = join(root, "notes"), courseFolder = join(folder, "courses");
const PAIRS = { "=": "definitions", "!": "laws", "$": "formulas", "~": "dates" };
export const slugs = () => readdirSync(folder).filter(name => name.endsWith(".txt")).map(name => name.slice(0, -4)).sort();

const cells = text => text.split(" | ").map(cell => cell.trim());
export const courseSlugs = () => readdirSync(courseFolder).filter(name => name.endsWith(".txt")).map(name => name.slice(0, -4)).sort();

/* syllabus null: a university course, whose topics are numbered as they come. */
export function parse(text, slug, syllabus) {
  const codes = syllabus && new Map(syllabus.map(t => [t.title, t.code]));
  let count = 0;
  const out = { subject: "", slug, review: "draft", sections: [] };
  let topic = null, line = 0;
  const fail = message => { throw new Error("notes/" + slug + ".txt line " + line + ": " + message); };
  for (const raw of text.split(/\r?\n/)) {
    line++;
    const value = raw.trim();
    if (!value) continue;
    if (value.startsWith("## ")) { out.sections.push({ title: value.slice(3), topics: [] }); topic = null; continue; }
    if (value.startsWith("# ")) {
      const title = value.slice(2), id = codes ? codes.get(title) : slug + "-" + ++count;
      if (!id) fail("\"" + title + "\" is not a syllabus topic.");
      if (!out.sections.length) fail("put a ## heading before the first topic.");
      topic = { id, title, summary: "", definitions: [], laws: [], formulas: [], dates: [], points: [], mistakes: [] };
      out.sections.at(-1).topics.push(topic);
      continue;
    }
    if (value.startsWith("@@ ")) { const [code, source, takers] = cells(value.slice(3)); if (!takers) fail("needs a course code, a source and who takes it."); out.course = { code, source, takers }; continue; }
    if (value.startsWith("@ ")) { out.subject = value.slice(2); continue; }
    if (!topic) fail("this line is outside a topic.");
    const kind = value.slice(0, 2);
    if (kind === "* ") topic.points.push(value.slice(2));
    else if (kind === "? ") topic.mistakes.push(value.slice(2));
    else if (kind === "> ") { const cut = value.indexOf(": ", 2); if (cut < 0) fail("needs a heading, a colon and then the text."); (topic.details ??= []).push([value.slice(2, cut), value.slice(cut + 2)]); }
    else if (kind === "% ") {
      const parts = cells(value.slice(2)), cut = parts.at(-1).lastIndexOf(" = ");
      if (parts.length < 3 || cut < 0) fail("a worked example needs a title, at least two steps, and = with the answer at the end.");
      const answer = parts.at(-1).slice(cut + 3); parts[parts.length - 1] = parts.at(-1).slice(0, cut);
      (topic.examples ??= []).push({ title: parts[0], steps: parts.slice(1), answer });
    }
    else if (kind === "^ ") { const [caption, ...head] = cells(value.slice(2)); if (head.length < 2) fail("a table needs a title and at least two columns."); (topic.tables ??= []).push({ caption, head, rows: [] }); }
    else if (kind === "| ") { const table = topic.tables?.at(-1), row = cells(value.slice(2)); if (!table || row.length !== table.head.length) fail("this row doesn't match the table above it."); table.rows.push(row); }
    else if (kind === "q ") { const cut = value.indexOf(" => "); if (cut < 0) fail("needs a question, => and then the answer."); (topic.practice ??= []).push([value.slice(2, cut), value.slice(cut + 4)]); }
    else if (kind === "[ ") (topic.reading ??= []).push(value.slice(2));
    else if (kind === "& ") (topic.illustrations ??= []).push(value.slice(2));
    else if (PAIRS[kind[0]] && kind[1] === " ") {
      const cut = value.indexOf(": ", 2);
      if (cut < 0) fail("needs a name, a colon and then the text.");
      topic[PAIRS[kind[0]]].push([value.slice(2, cut), value.slice(cut + 2)]);
    } else topic.summary += (topic.summary ? " " : "") + value;
  }
  return out;
}

export function buildNotes(slug) {
  const { topics } = JSON.parse(readFileSync(join(root, "GradePath-Question-Bank/topics", slug + ".json"), "utf8"));
  return parse(readFileSync(join(folder, slug + ".txt"), "utf8"), slug, topics);
}
export const buildCourse = slug => parse(readFileSync(join(courseFolder, slug + ".txt"), "utf8"), slug, null);
const topicsOf = notes => notes.sections.flatMap(s => s.topics);
export const buildIndex = () => ({ subjects: slugs().map(slug => {
  const notes = buildNotes(slug), all = topicsOf(notes);
  return { slug, name: notes.subject, topics: all.length, formulas: all.reduce((n, t) => n + t.formulas.length, 0), laws: all.reduce((n, t) => n + t.laws.length, 0) };
}), courses: courseSlugs().map(slug => { const notes = buildCourse(slug); return { slug, name: notes.subject, code: notes.course.code, topics: topicsOf(notes).length }; }) });

/* The file behind /notes/<name>.json, or null. */
/* Every topic's name, for Ctrl+K. */
const buildTopics = () => ({ topics: [...slugs().map(buildNotes), ...courseSlugs().map(buildCourse)].flatMap(notes => topicsOf(notes).map(t => ({ id: t.id, title: t.title, slug: notes.slug, subject: notes.subject, ...(notes.course ? { course: notes.course.code } : {}) }))) });
export const notesFile = name => name === "index" ? buildIndex() : name === "topics" ? buildTopics() : slugs().includes(name) ? buildNotes(name) : courseSlugs().includes(name) ? buildCourse(name) : null;

export function writeNotes(target) {
  mkdirSync(target, { recursive: true });
  const index = buildIndex();
  writeFileSync(join(target, "index.json"), JSON.stringify(index)); writeFileSync(join(target, "topics.json"), JSON.stringify(buildTopics()));
  for (const s of index.subjects) writeFileSync(join(target, s.slug + ".json"), JSON.stringify(buildNotes(s.slug)));
  for (const c of index.courses) writeFileSync(join(target, c.slug + ".json"), JSON.stringify(buildCourse(c.slug)));
  return [...index.subjects, ...index.courses].reduce((n, s) => n + s.topics, 0);
}
