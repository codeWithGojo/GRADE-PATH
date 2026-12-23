// Answers study questions without internet, by looking them up in GradePath's own notes, formulas and questions.
// It is a search, not an AI, and every answer says so.
const STOP = new Set("about above after again also and answer any are because been between both but calculate can could define describe did does each explain find following for from give given has have help her his how into its let list make many meaning mean means more most much not please question revise some such tell than that the their them then there these they this those topic understand use used using was were what when where which while who why will with work would you your jamb waec neco exam".split(" "));
const words = text => (String(text || "").toLowerCase().normalize("NFKD").match(/[a-z]{3,}/g) || []).filter(word => !STOP.has(word)).map(word => word.replace(/(ies)$/, "y").replace(/([^s])s$/, "$1"));
const NOTE = "This is an offline answer from GradePath's library, not the AI.";

/* library: { questions: bank questions, formulas: formula topics, notes: note topics } */
export function createOfflineHelper(library) {
  const entries = [
    ...library.questions.filter(q => q.type === "objective" && q.explanation).map(q => ({ kind: "question", item: q, subject: q.subject, strong: words(q.topic + " " + q.objective), weak: words(q.stem + " " + q.explanation) })),
    ...library.formulas.map(f => ({ kind: "formula", item: f, subject: f.discipline, strong: words(f.title + " " + f.principle), weak: words(f.explanation + " " + f.symbols.map(s => s.name).join(" ")) }))
    , ...(library.notes || []).map(n => ({ kind: "note", item: n, subject: n.subject, strong: words(n.title + " " + [...n.definitions, ...n.laws].map(([term]) => term).join(" ")), weak: words(n.summary + " " + [...n.definitions, ...n.laws].map(([, text]) => text).join(" ") + " " + n.points.join(" ")) }))
  ].map(entry => ({ ...entry, strong: new Set(entry.strong), weak: new Set(entry.weak) }));
  const seen = new Map();
  for (const entry of entries) for (const word of new Set([...entry.strong, ...entry.weak])) seen.set(word, (seen.get(word) || 0) + 1);

  function search(question, subject) {
    const asked = [...new Set(words(question))];
    if (!asked.length) return [];
    const weight = word => Math.log(1 + entries.length / (seen.get(word) || entries.length));
    const best = asked.reduce((sum, word) => sum + (seen.has(word) ? weight(word) : 3), 0);
    return entries.map(entry => {
      let score = 0;
      for (const word of asked) score += (entry.strong.has(word) ? 1.5 : entry.weak.has(word) ? 1 : 0) * weight(word);
      const covered = asked.reduce((sum, word) => sum + (entry.strong.has(word) || entry.weak.has(word) ? weight(word) : 0), 0);
      return { ...entry, covered: covered / best, match: score / best, score: score * (subject && entry.subject === subject ? 1.3 : 1) };
    }).filter(entry => entry.match >= 0.5 && (entry.kind !== "note" || entry.covered >= 0.6)) // a note covers many words, so most of the question must be in it
      .sort((a, b) => b.score - a.score);
  }

  /* A note topic can be long, so the lines that match the question come first and the rest is left for the page. */
  function describeNote(item, asked) {
    const hits = text => words(text).filter(word => asked.has(word)).length;
    const lines = [...item.definitions, ...item.laws].map(([term, text]) => ({ text: term + ": " + text, score: hits(term) * 3 + hits(text) }))
      .concat(item.formulas.map(([name, text]) => ({ text: name + ": " + text, score: hits(name) * 2 })), item.points.map(text => ({ text, score: hits(text) })))
      .filter(line => line.score).sort((a, b) => b.score - a.score).slice(0, 4);
    return [item.title + " (" + item.subject + ")", item.summary, ...lines.map(line => "• " + line.text), "Read the full topic in Study notes."].join("\n");
  }
  const describe = ({ kind, item }, asked) => kind === "note" ? describeNote(item, asked) : kind === "formula"
    ? [item.title + ": " + item.display, item.symbols.map(s => s.symbol + " = " + s.name + " (" + s.unit + ")").join(", "), item.explanation, item.example ? "Example: " + item.example.prompt : ""].filter(Boolean).join("\n")
    : [item.topic + " (" + item.subject + ")", "Question: " + item.stem, "Answer: " + item.options[item.answer], "Why: " + item.explanation].join("\n");

  return function help({ mode, question, subject, extracts }) {
    const none = answer => ({ answer: NOTE + "\n\n" + answer, sources: [], questions: [] });
    if (mode === "admissions") return none("Admission questions need the internet, because requirements change every year. Check JAMB IBASS or the university's own page.");
    if (mode === "code") return none("Help with code needs the AI assistant, which needs the internet. Ask your teacher to connect it.");
    if (extracts.length && mode !== "quiz") {
      const asked = new Set(words(question));
      const lines = extracts.flatMap(extract => extract.text.split(/(?<=[.!?])\s+/).map(text => ({ extract, text, hits: words(text).filter(word => asked.has(word)).length })))
        .filter(line => line.hits).sort((a, b) => b.hits - a.hits).slice(0, 4);
      if (!lines.length) return none("Nothing in this note matches your question. Try words that appear in the note.");
      const used = [...new Set(lines.map(line => line.extract))];
      return { answer: NOTE + " These lines from your note match your question:\n\n" + lines.map(line => "• " + line.text.trim()).join("\n"),
        sources: used.map(({ id, title, location, text }) => ({ id, title, location, excerpt: text.slice(0, 260) })), questions: [] };
    }
    const found = search(question, subject);
    if (mode === "quiz") {
      const quiz = found.filter(entry => entry.kind === "question" && entry.item.options.length === 4 && !entry.item.image && !entry.item.passageId).slice(0, 4);
      if (!quiz.length) return none("No practice questions match that topic yet. Try a topic name such as \"photosynthesis\", or open Practice.");
      return { answer: NOTE + " Here are practice questions on your topic.", sources: [], questions: quiz.map(({ item }) => ({ prompt: item.stem, options: item.options, answer: item.answer, explanation: item.explanation })) };
    }
    if (!found.length) return none("Nothing in the library matches that closely enough. Try the topic's name, such as \"Ohm's law\", or open Study notes or the Formula library.");
    const terms = new Set(words(question));
    /* At most one note and one question each time, so one topic doesn't fill the answer. */
    const chosen = found.filter((entry, i) => entry.kind === "formula" || found.findIndex(other => other.kind === entry.kind) === i).slice(0, 3).sort((a, b) => (b.kind === "note") - (a.kind === "note"));
    return none(chosen.map(entry => describe(entry, terms)).join("\n\n"));
  };
}
