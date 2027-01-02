// The study assistant. It uses the school's own AI key, or the school's GradePath link, when there is internet.
// Without either it falls back to a search of GradePath's own library (offline-helper.js).
// Questions go out without the student's name, and are not stored on this computer.
import { ExamError } from "./exam-service.js";
import { createOfflineHelper } from "./offline-helper.js";
import { studyLibrary, tutorCore } from "./shared.js";

const DEFAULTS = { room: true, assistant: true, perDay: 20 };
export const DEFAULT_MODEL = "gpt-4.1-mini";

export function createAssistant({ service, clock = () => Date.now(), fetch = globalThis.fetch }) {
  let cloud = null, helper = null, protection = {};
  let lastError = "";

  const settings = () => ({ ...DEFAULTS, ...service.setting("study") });
  function saveSettings(input = {}, staffId = null) {
    const next = settings();
    for (const key of ["room", "assistant"]) if (typeof input[key] === "boolean") next[key] = input[key];
    if (input.perDay !== undefined) {
      if (!Number.isInteger(input.perDay) || input.perDay < 1 || input.perDay > 200) throw new ExamError(400, "Choose between 1 and 200 questions a day.");
      next.perDay = input.perDay;
    }
    service.saveSetting("study", next);
    service.log(staffId, "study.settings", {});
    return next;
  }

  /* The school's own key. It is typed only in the School Box window and encrypted there (Windows DPAPI). */
  function saveKey(value) {
    const key = String(value || "").trim();
    if (!key) { service.saveSetting("assistant-key", null); lastError = ""; return status(); }
    if (!/^sk-[\w-]{20,300}$/.test(key)) throw new Error("That doesn't look like an OpenAI API key. It starts with sk-.");
    if (!protection.protect || !protection.unprotect) throw new Error("This computer can't store the key safely, so it was not saved.");
    service.saveSetting("assistant-key", { value: protection.protect(key) });
    lastError = "";
    return status();
  }
  function ownKey() {
    const saved = service.setting("assistant-key");
    if (!saved?.value || !protection.unprotect) return "";
    try { return protection.unprotect(saved.value); } catch { return ""; } // copied from another computer
  }

  const route = () => ownKey() ? "own" : cloud?.status().linked && !cloud.status().revoked ? "linked" : "offline";
  const status = () => ({ ...settings(), route: route(), keySaved: Boolean(service.setting("assistant-key")), lastError });

  const today = () => new Date(clock() + 3_600_000).toISOString().slice(0, 10); // Nigerian day
  const uses = () => { const saved = service.setting("assistant-uses"); return saved?.day === today() ? saved : { day: today(), counts: {} }; };
  function allowance(studentId) {
    const limit = settings().perDay;
    return { limit, remaining: Math.max(0, limit - (uses().counts[studentId] || 0)) };
  }
  function count(studentId, change) {
    const saved = uses();
    saved.counts[studentId] = Math.max(0, (saved.counts[studentId] || 0) + change);
    service.saveSetting("assistant-uses", saved);
  }

  async function ask(studentId, input) {
    if (!settings().assistant) throw new ExamError(403, "Your school has switched the assistant off.");
    let prepared;
    try { prepared = tutorCore.prepareQuestion(input); } catch (error) { throw new ExamError(error.status || 400, error.message); }
    const way = route();
    if (way !== "offline") {
      if (!allowance(studentId).remaining) throw new ExamError(402, "You've used today's questions. Come back tomorrow.");
      count(studentId, 1);
      try {
        const { answer, sources, questions, result } = way === "own"
          ? await tutorCore.answerQuestion(prepared, { key: ownKey(), model: DEFAULT_MODEL }, fetch)
          : await cloud.tutor({ ...prepared, type: input.type });
        if (["solve", "diagram"].includes(prepared.mode) && !result) throw new Error("It sent no worked result."); // a website older than this box
        lastError = "";
        return { answer, sources, questions, ...(result ? { result } : {}), remaining: allowance(studentId).remaining };
      } catch (error) {
        count(studentId, -1);
        lastError = way === "own" ? "The last question didn't reach the AI. Check the internet connection and the API key." : "The last question didn't reach GradePath's AI. " + error.message;
      }
    }
    /* A library search can't work a problem or plan a diagram, so it says so instead of answering something else. */
    if (["solve", "diagram"].includes(prepared.mode)) throw new ExamError(503, way === "offline" ? "This needs the AI tutor, which your school hasn't connected." : "The AI tutor can't be reached now. Try again later.");
    helper ??= createOfflineHelper(studyLibrary());
    return { ...helper(prepared), remaining: allowance(studentId).remaining };
  }

  return { ask, allowance, settings, saveSettings, saveKey, status, connect(options) { cloud = options.cloud || null; protection = { protect: options.protect, unprotect: options.unprotect }; } };
}
