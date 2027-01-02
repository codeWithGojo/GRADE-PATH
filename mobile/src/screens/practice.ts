/* Practise: sets by subject and topic, timed or not, applied reasoning, weak topics, mistakes, bookmarks, progress and the school leaderboard. */
import { api, back, go, live, me, owner, practice, start, store, swapView, type View } from "../app.ts";
import { LIMIT_REACHED, type Setup } from "../practice.ts";
import { openPlus, sellsPlus } from "./plus.ts";
import type { Attempt, Leaderboard, Question, Snapshot } from "../types.ts";
import { act, ago, ask, bar, button, card, choices, clock, day, empty, field, fill, h, iconButton, list, many, measure, more, note, rich, row, section, select, small, stat, stats, tag, toast } from "../ui.ts";

export async function begin(setup: Setup) {
  practice.closeStale();
  const on = practice.state.session;
  if (on) {
    if (await ask("You have a set in progress", `“${on.label}” isn't finished. Starting another ends it without marking it.`, "Continue that set", { no: "End it and start new" })) { go(player()); return; }
    if (!await ask("End that set?", "Its answers won't be marked.", "End it and start new", { danger: true })) return;
    practice.abandon();
  }
  const session = await practice.start(setup);
  if (session === LIMIT_REACHED && sellsPlus()) { openPlus("You've used today's 3 free practice sets. More open tomorrow. Your mistakes and bookmarks are always open."); return; }
  if (session === LIMIT_REACHED) { toast("Free accounts get 3 practice sets a day. More open tomorrow. Your mistakes and bookmarks are always open.", "info"); return; }
  if (!session) { toast("No questions match those choices yet. Try another topic or level.", "bad"); return; }
  go(player());
}
const mix = <T,>(items: T[]) => { const a = [...items]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const weakIds = () => { const wanted = new Set(practice.weak.slice(0, 6).map(w => w.subject + "|" + w.topic)); return mix(practice.questions.filter(q => wanted.has(q.subject + "|" + q.topic)).map(q => q.id)).slice(0, 10); };
export const linkText = () => !store.sound ? "This phone's storage is full, so new practice may not be kept." : !owner() ? "Saved on this phone. Sign in to keep it with your account." : { account: "Saved to your account.", saving: "Saving to your account…", waiting: "Waiting for a connection. Your practice is safe on this phone.", device: "Saved on this phone." }[practice.link];

export function practiceHome(): View {
  const el = h("div", { class: "stack" }); let off = () => {};
  const draw = () => {
    const s = practice.state, on = s.session, p = practice.performance, review = s.mistakes.filter(m => !m.understood).length, weak = practice.weak;
    fill(el, practice.notice ? note("info", h("p", {}, practice.notice)) : null,
      on ? card(h("div", {}, h("p", { class: "eyebrow" }, "Carry on"), h("h2", {}, on.label)), bar(Object.keys(on.answers).length / on.questionIds.length * 100, "Answered"), small(`${Object.keys(on.answers).length} of ${on.questionIds.length} answered` + (on.endsAt ? ", " + clock(Math.max(0, on.endsAt - Date.now())) + " left" : "")), button("Continue", () => go(player()), "primary")) : null,
      card(h("h2", {}, "New practice set"), h("p", { class: "muted" }, "Pick a subject and topic, or mix everything."), h("div", { class: "buttons" }, button("Choose a set", () => go(setup()), on ? "plain" : "primary"), button("Quick 10", e => void act(e, () => begin({ count: 10, label: "Quick practice" }))))),
      list([
        row({ icon: "growth", title: "Weak topics", text: weak.length ? weak.slice(0, 2).map(w => w.topic).join(", ") : "Shown after you've answered a few questions", ...(weak.length ? { onclick: e => void act(e, () => begin({ mode: "weak", ids: weakIds(), label: "Weak topics" })) } : {}) }),
        row({ icon: "exam", title: "Applied reasoning", text: "Questions set in everyday situations", onclick: e => void act(e, () => begin({ reasoningType: "applied", count: 10, label: "Applied reasoning" })) }),
        row({ icon: "error", title: "Mistakes", text: review ? many(review, "question") + " to go over" : "Nothing to go over", onclick: () => go(mistakes()) }),
        row({ icon: "bookmark", title: "Bookmarks", text: many(s.bookmarks.length, "question") + " saved", onclick: () => go(bookmarks()) }),
        row({ icon: "results", title: "Progress", text: p.average === null ? "No sets finished yet" : `${p.average}% average over ${many(p.attempts, "set")}`, onclick: () => go(progress()) }),
        row({ icon: "trophy", title: "Leaderboard", text: "This week at your school", onclick: () => go(board()) })]),
      h("p", { class: "help" }, linkText()));
  };
  return { title: "Practice", el, show: () => { practice.closeStale(); off(); off = practice.onChange(draw); draw(); void practice.sync(); }, hide: () => { off(); practice.notice = ""; } };
}

const picked = { subject: "", topic: "", difficulty: "mixed", count: 10, seconds: 0 };
export function setup(subject = picked.subject, topic = ""): View {
  picked.subject = subject; picked.topic = topic;
  const topicBox = h("div", {});
  const drawTopics = () => fill(topicBox, picked.subject ? field("Topic", select([["", "All topics"], ...practice.topics(picked.subject).map(([t, n]): [string, string] => [t, `${t} (${n})`])], picked.topic, v => { picked.topic = v; })) : null);
  drawTopics();
  return { title: "Choose a set", el: h("div", { class: "stack" },
    card(field("Subject", select([["", "All subjects, mixed"], ...practice.subjects().map(([s, n]): [string, string] => [s, `${s} (${n})`])], picked.subject, v => { picked.subject = v; picked.topic = ""; drawTopics(); })), topicBox),
    section("Level", choices("Level", [["mixed", "Mixed"], ["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]], picked.difficulty, v => { picked.difficulty = v; })),
    section("Questions", choices("Questions", [[5, "5"], [10, "10"], [20, "20"], [40, "40"]], picked.count, v => { picked.count = v; })),
    section("Time", choices("Time", [[0, "No timer"], [300, "5 min"], [600, "10 min"], [1200, "20 min"], [2400, "40 min"]], picked.seconds, v => { picked.seconds = v; })),
    button("Start", e => void act(e, async () => { const { ...chosen } = picked; await back(); await begin(chosen); }), "primary"), h("p", { class: "help" }, "Numbers in brackets show how many questions there are.")) };
}

/* ---------- one question, used here and in results ---------- */
type AnyQuestion = Question | Snapshot;
const passage = (q: AnyQuestion) => "passage" in q && q.passage ? h("details", { class: "more passage", open: true }, h("summary", {}, "Passage"), h("div", {}, rich("p", q.passage))) : null;
const figure = (q: AnyQuestion) => "image" in q && q.image?.src.startsWith("data:image/") ? h("img", { class: "figure", src: q.image.src, alt: q.image.alt || "Diagram for this question" }) : null;
const letter = (i: number) => String.fromCharCode(65 + i);
export function reviewed(q: AnyQuestion, given: number | null) {
  return [passage(q), rich("p", q.stem, { class: "stem" }), figure(q), h("div", { class: "options" }, q.options.map((o, i) => h("div", { class: "option" + (i === q.answer ? " right" : i === given ? " wrong" : "") }, h("span", { class: "letter", "aria-hidden": "true" }, letter(i)), rich("span", o), i === q.answer ? tag(i === given ? "Your answer, right" : "Right answer", "good") : i === given ? tag("Your answer", "bad") : null))),
    q.explanation ? h("div", {}, h("h3", {}, "Why"), rich("p", q.explanation)) : null, h("div", { class: "tags" }, practice.labels(q).filter(Boolean).map(t => tag(t)))];
}

export function player(): View {
  let timer: ReturnType<typeof setInterval> | undefined, done = false;
  const body = h("div", { class: "paper-body" }), left = h("span", { class: "timer", role: "timer", "aria-label": "Time left" }), title = h("strong", {}), at = small(), foot = h("div", { class: "paper-foot" }), end = h("div", { class: "bar-end" });
  const el = h("div", { class: "paper" }, h("div", { class: "paper-top" }, iconButton("back", "Leave this set", () => void back()), h("div", {}, title, at), left, end), body, foot);
  const finish = () => { if (done) return; done = true; const attempt = practice.finish(); swapView(attempt ? result(attempt) : practiceHome()); };
  const hand = async () => { const s = practice.state.session!, blank = s.questionIds.length - Object.keys(s.answers).length; if (!blank || await ask("Finish this set?", many(blank, "question") + (blank === 1 ? " has" : " have") + " no answer.", "Finish", { no: "Go back" })) finish(); };
  const draw = (focus = false) => {
    const s = practice.state.session;
    if (!s) { if (!done) swapView(practiceHome()); return; }
    const id = s.questionIds[s.current], q = practice.find(id), n = s.questionIds.length, last = s.current === n - 1;
    title.textContent = s.label; at.textContent = `Question ${s.current + 1} of ${n}`;
    if (!q) { fill(body, note("warn", h("p", {}, "This question isn't in this version of the app. Go to the next one."))); }
    else {
      const on = practice.marked(id);
      fill(end, iconButton("bookmark", on ? "Remove bookmark" : "Bookmark", () => { practice.bookmark(id, !practice.marked(id)); toast(practice.marked(id) ? "Bookmarked" : "Bookmark removed"); draw(); }, { "aria-pressed": String(on), style: on ? "color:var(--amber-400)" : undefined }));
      fill(body, h("section", { class: "question", tabIndex: -1 }, h("p", { class: "help" }, q.subject + ", " + q.topic), passage(q), rich("p", q.stem, { class: "stem" }), figure(q),
        h("div", { class: "options", role: "radiogroup", "aria-label": "Answers" }, q.options.map((o, i) => h("button", { type: "button", class: "option", role: "radio", "aria-checked": String(s.answers[id] === i), onclick: () => { practice.answer(id, i); draw(); body.querySelectorAll<HTMLElement>(".option")[i]?.focus({ preventScroll: true }); } }, h("span", { class: "letter", "aria-hidden": "true" }, letter(i)), rich("span", o)))),
        h("div", { class: "tags" }, practice.labels(q).filter(Boolean).map(t => tag(t)))));
    }
    const step = (by: number) => { practice.move(s.current + by); draw(true); body.scrollTop = 0; };
    fill(foot, button("Previous", () => step(-1)), last ? button("Finish", () => void hand(), "primary") : button("Next", () => step(1), "primary"));
    (foot.firstChild as HTMLButtonElement).disabled = s.current === 0;
    if (focus) body.querySelector<HTMLElement>(".question")?.focus({ preventScroll: true });
  };
  const tick = () => { const s = practice.state.session; left.hidden = !s?.endsAt; if (!s?.endsAt) return; const ms = Math.max(0, s.endsAt - Date.now()); left.textContent = clock(ms); left.dataset.low = String(ms < 60_000); if (!ms) { toast("Time is up. Your set has been marked."); finish(); } };
  return { title: "Practice set", el, bare: true, show: () => { practice.playing = true; draw(); tick(); clearInterval(timer); timer = setInterval(tick, 500); }, hide: () => { practice.playing = false; clearInterval(timer); },
    leaving: async () => { if (practice.state.session) toast("Your set is saved. Carry on whenever you like."); return true; } };
}

export function result(a: Attempt): View {
  const percent = Math.round(a.correct / a.total * 100), wrong = a.responses.filter(r => !r.correct), item = (r: Attempt["responses"][number], i: number) => {
    const q = practice.find(r.questionId); return q ? h("details", { class: "more" }, h("summary", {}, `${i + 1}. `, r.correct ? tag("Right", "good") : r.given === null ? tag("Not answered") : tag("Wrong", "bad"), " " + q.topic), h("div", {}, reviewed(q, r.given))) : null; };
  return { title: "Your result", el: h("div", { class: "stack" }, card(h("p", { class: "eyebrow" }, a.label), h("p", { class: "big-score" }, `${a.correct}/${a.total} `, small(percent + "%")), bar(percent, percent + "%", percent >= 65 ? "good" : percent >= 50 ? "info" : "warn"), small(`Done in ${clock(a.durationMs)}, ${ago(a.at)}`)),
    h("div", { class: "buttons" }, wrong.length ? button("Try the missed ones", e => void act(e, () => begin({ mode: "retry", ids: wrong.map(r => r.questionId), label: "Retry: " + a.label.replace(/^Retry: /, "") })), "primary") : null, button("Done", () => void back(), wrong.length ? "plain" : "primary")),
    section("Go over your answers", h("div", { class: "list" }, a.responses.map(item)))) };
}

export function mistakes(): View {
  const el = h("div", { class: "stack" }), draw = () => {
    const all = practice.state.mistakes.filter(m => practice.find(m.id)), open = all.filter(m => !m.understood), item = (m: typeof all[number]) => { const q = practice.find(m.id)!; return h("details", { class: "more" }, h("summary", {}, q.topic + " ", tag(q.subject)), h("div", {}, reviewed(q, m.given), button(m.understood ? "Go over it again later" : "I understand this now", () => { practice.understood(m.id, !m.understood); draw(); }))); };
    fill(el, open.length ? [button(`Practise ${many(Math.min(open.length, 20), "mistake")}`, e => void act(e, () => begin({ mode: "mistakes", ids: mix(open.map(m => m.id)).slice(0, 20), label: "My mistakes" })), "primary"), h("div", { class: "list" }, open.slice(0, 60).map(item))] : empty("success", "Nothing to go over", "Questions you get wrong are kept here so you can learn from them."),
      all.length > open.length ? section("Understood", h("div", { class: "list" }, all.filter(m => m.understood).slice(0, 60).map(item))) : null);
  };
  return { title: "Mistakes", el, show: draw };
}
export function bookmarks(): View {
  const el = h("div", { class: "stack" }), draw = () => {
    const all = practice.state.bookmarks;
    fill(el, all.length ? [button("Practise bookmarks", e => void act(e, () => begin({ mode: "bookmarks", ids: mix(all.map(q => q.id)).slice(0, 40), label: "My bookmarks" })), "primary"), h("div", { class: "list" }, all.map(q => h("details", { class: "more" }, h("summary", {}, q.topic + " ", tag(q.subject)), h("div", {}, reviewed(q, null), button("Remove bookmark", () => { practice.bookmark(q.id, false); draw(); })))))] : empty("bookmark", "No bookmarks yet", "Tap the bookmark at the top of a question to keep it here."));
  };
  return { title: "Bookmarks", el, show: draw };
}
export function progress(): View {
  const el = h("div", { class: "stack" });
  return { title: "Progress", el, show: () => {
    const p = practice.performance, sets = [...practice.state.attempts].sort((a, b) => b.at - a.at);
    if (!sets.length) { fill(el, empty("results", "No practice yet", "Finish a set and your progress shows here.", button("Choose a set", () => go(setup()), "primary"))); return; }
    const week = p.activity.slice(-7);
    fill(el, stats(stat("Average", p.average + "%"), stat("Answered", p.answered.toLocaleString("en-NG")), stat("Sets", p.attempts), stat("This week", many(week.reduce((n, d) => n + d.questions, 0), "question"), many(week.filter(d => d.questions).length, "day") + " active")),
      p.improvement ? note(p.improvement.recent >= p.improvement.before ? "good" : "info", h("p", {}, `Your last ${p.improvement.sets} sets average ${p.improvement.recent}%. The ${p.improvement.sets} before averaged ${p.improvement.before}%.`)) : null,
      section("By subject", card(...p.subjectList.map(s => measure(s.subject, s.accuracy, `${s.accuracy}% of ${s.total}`)))), practice.weak.length ? section("Needs work", card(...practice.weak.slice(0, 6).map(w => measure(w.topic, w.accuracy, `${w.accuracy}% of ${w.total}`, "warn")))) : null,
      section("Past sets", list(sets.slice(0, 40).map(a => row({ title: a.label, text: `${day(a.at)}, ${a.subject}`, end: `${a.correct}/${a.total}`, onclick: () => go(result(a)) })))));
  } };
}

let scope = "school", child = "";
export function board(): View {
  const intro = h("p", { class: "help" }, "Joining is your choice. Other students see a made-up nickname, never your name, email or answers.");
  if (!owner()) return { title: "Leaderboard", el: h("div", { class: "stack" }, empty("trophy", "Sign in to see it", "Leaderboards are for students whose school uses GradePath.", button("Sign in", () => { store.removeItem("guest"); start(); }, "primary"))) };
  const data = live<Leaderboard>(() => "/practice/leaderboard?scope=" + scope + "&student=" + encodeURIComponent(child || me.place.id), (d, reload) => {
    if (!d.available) return empty("trophy", "Not available yet", "School leaderboards aren't switched on. Your own progress is under Progress.");
    const mine = d.schools.find(s => s.studentId === d.studentId);
    if (!mine) return empty("trophy", "No school linked", "Ask your school for a student code and enter it under Profile.");
    const change = (body: object, done: string) => (e: MouseEvent) => void act(e, async () => { await api("/practice/leaderboard", { method: "PUT", body: { studentId: d.studentId, scope, ...body } }); await reload(); }, done), short = Math.max(0, (d.minimum || 0) - (d.answered || 0));
    return [d.schools.length > 1 ? field("School", select(d.schools.map((s): [string, string] => [s.studentId, s.school]), d.studentId!, v => { child = v; void data.again(); })) : null, mine.className ? choices("Show", [["school", "Whole school"], ["class", mine.className]], d.scope || "school", v => { scope = v; void data.again(); }) : null,
      mine.joined ? note("info", h("p", {}, `You are ${mine.nickname}. ` + (short ? `Answer ${many(short, "more different question", "more different questions")} this week to be ranked.` : "You've answered enough to be ranked."))) : card(h("p", {}, "You haven't joined, so you aren't shown. Only practice you do after joining counts."), button("Join with a nickname", change({ join: true }, "You've joined"), "primary")),
      d.board?.length ? list(d.board.map(r => row({ icon: r.rank <= 3 ? "trophy" : "user", title: `${r.rank}. ${r.nickname}${r.me ? " (you)" : ""}`, text: many(r.answered, "question"), end: r.correct + " right" }))) : empty("trophy", "No places yet", d.members ? `Nobody has answered ${d.minimum} questions this week yet.` : "Nobody at this school has joined yet."),
      mine.joined ? h("div", { class: "buttons" }, button("New nickname", change({ join: true, newName: true }, "")), button("Leave", e => void (async () => { if (await ask("Leave the leaderboard?", "Your nickname and this board's record of your answers are removed. Your own practice history stays.", "Leave", { danger: true, no: "Stay" })) await act(e, async () => { await api("/practice/leaderboard", { method: "PUT", body: { studentId: d.studentId, scope, join: false } }); await reload(); }); })())) : null,
      h("div", { class: "list" }, more("How it works", h("ul", {}, ["GradePath's server marks each set. Scores sent by a phone are never used.", "Only new sets started online count. Retries, bookmarks and rushed guesses don't.", "A question counts once a week, using your first answer.", "The list starts again every Monday. It's for encouragement, not grades."].map(t => h("li", {}, t)))))].filter(n => n !== null);
  });
  const el = h("div", { class: "stack" }, intro, data.el);
  return { title: "Leaderboard", el, show: () => void data.load() };
}

