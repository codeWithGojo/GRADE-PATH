// Answers study questions without internet, by looking them up in GradePath's own questions and formulas.
// It is a search, not an AI, and every answer says so.
const STOP = new Set("about above after again also and answer any are because been between both but calculate can could define describe did does each explain find following for from give given has have help her his how into its let list make many meaning mean means more most much not please question revise some such tell than that the their them then there these they this those topic understand use used using was were what when where which while who why will with work would you your jamb waec neco exam".split(" "));
const words = text => (String(text || "").toLowerCase().normalize("NFKD").match(/[a-z]{3,}/g) || []).filter(word => !STOP.has(word)).map(word => word.replace(/(ies)$/, "y").replace(/([^s])s$/, "$1"));
const NOTE = "This is an offline answer from GradePath's library, not the AI.";

/* library: { questions: bank questions, formulas: formula topics } */
export function createOfflineHelper(library) {
  const entries = [
    ...library.questions.filter(q => q.type === "objective" && q.explanation).map(q => ({ kind: "question", item: q, subject: q.subject, strong: words(q.topic + " " + q.objective), weak: words(q.stem + " " + q.explanation) })),
    ...library.formulas.map(f => ({ kind: "formula", item: f, subject: f.discipline, strong: words(f.title + " " + f.principle), weak: words(f.explanation + " " + f.symbols.map(s => s.name).join(" ")) }))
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
      return { ...entry, match: score / best, score: score * (subject && entry.subject === subject ? 1.3 : 1) };
    }).filter(entry => entry.match >= 0.5).sort((a, b) => b.score - a.score);
  }

  const describe = ({ kind, item }) => kind === "formula"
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
    if (!found.length) return none("Nothing in the library matches that closely enough. Try the topic's name, such as \"Ohm's law\", or open the Formula library or Question library.");
    return none(found.slice(0, 3).map(describe).join("\n\n"));
  };
}
