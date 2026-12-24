/* Study notes: notes/<subject>.txt → one JSON file per subject at /notes/<subject>.json, plus /notes/index.json.
   The text files are written by hand, one line per point, so a teacher can correct them without touching code:
     @ Subject      ## Part of the syllabus      # Topic (must be a topic in GradePath-Question-Bank/topics/)
     plain text = summary    = Term: meaning    ! Law: statement    $ Name: formula    * must remember    ~ Date: event    ? common mistake */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url)), folder = join(root, "notes");
const PAIRS = { "=": "definitions", "!": "laws", "$": "formulas", "~": "dates" };
export const slugs = () => readdirSync(folder).filter(name => name.endsWith(".txt")).map(name => name.slice(0, -4)).sort();

export function parse(text, slug, syllabus) {
  const codes = new Map(syllabus.map(t => [t.title, t.code]));
  const out = { subject: "", slug, review: "draft", sections: [] };
  let topic = null, line = 0;
  const fail = message => { throw new Error("notes/" + slug + ".txt line " + line + ": " + message); };
  for (const raw of text.split(/\r?\n/)) {
    line++;
    const value = raw.trim();
    if (!value) continue;
    if (value.startsWith("## ")) { out.sections.push({ title: value.slice(3), topics: [] }); topic = null; continue; }
    if (value.startsWith("# ")) {
      const title = value.slice(2), id = codes.get(title);
      if (!id) fail("\"" + title + "\" is not a syllabus topic.");
      if (!out.sections.length) fail("put a ## heading before the first topic.");
      topic = { id, title, summary: "", definitions: [], laws: [], formulas: [], dates: [], points: [], mistakes: [] };
      out.sections.at(-1).topics.push(topic);
      continue;
    }
    if (value.startsWith("@ ")) { out.subject = value.slice(2); continue; }
    if (!topic) fail("this line is outside a topic.");
    const kind = value.slice(0, 2);
    if (kind === "* ") topic.points.push(value.slice(2));
    else if (kind === "? ") topic.mistakes.push(value.slice(2));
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
const topicsOf = notes => notes.sections.flatMap(s => s.topics);
export const buildIndex = () => ({ subjects: slugs().map(slug => {
  const notes = buildNotes(slug), all = topicsOf(notes);
  return { slug, name: notes.subject, topics: all.length, formulas: all.reduce((n, t) => n + t.formulas.length, 0), laws: all.reduce((n, t) => n + t.laws.length, 0) };
}) });

/* The file behind /notes/<name>.json, or null. */
/* Every topic's name, for Ctrl+K. */
const buildTopics = () => ({ topics: slugs().flatMap(slug => { const notes = buildNotes(slug); return topicsOf(notes).map(t => ({ id: t.id, title: t.title, slug, subject: notes.subject })); }) });
export const notesFile = name => name === "index" ? buildIndex() : name === "topics" ? buildTopics() : slugs().includes(name) ? buildNotes(name) : null;

export function writeNotes(target) {
  mkdirSync(target, { recursive: true });
  const index = buildIndex();
  writeFileSync(join(target, "index.json"), JSON.stringify(index)); writeFileSync(join(target, "topics.json"), JSON.stringify(buildTopics()));
  for (const s of index.subjects) writeFileSync(join(target, s.slug + ".json"), JSON.stringify(buildNotes(s.slug)));
  return index.subjects.reduce((n, s) => n + s.topics, 0);
}
