/* Practice on the phone. It works with no account and no internet; signed in, it is kept in step with the same practice on the website.
   Marking, sets, mistakes and progress are the website's own code (practice-centre-core.js). */
import Core from "@gradepath/practice";
import Bank from "@gradepath/bank";
import Content from "@gradepath/bank-content";
import Quota from "@gradepath/quota";
import type { Attempt, PracticeState, Question, Session, Snapshot } from "./types.ts";
import type { Store } from "./store.ts";
import type { Api, ApiError } from "./api.ts";

export interface Setup { mode?: string; ids?: string[]; label?: string; subject?: string; topic?: string; difficulty?: string; count?: number; seconds?: number; reasoningType?: string }
type Remote = { now: number; session: Session | null; skipped?: string[] };
export type Link = "device" | "saving" | "account" | "waiting";
export const LIMIT_REACHED = "limit";

export class Practice {
  readonly questions: Question[] = Core.bankQuestions(Content, Bank);
  private byId = new Map(this.questions.map(q => [q.id, q]));
  state: PracticeState; owner = ""; link: Link = "device"; notice = "";
  private signedIn = false; private plus = false; private syncing: Promise<void> | null = null; private again = false; private soon: ReturnType<typeof setTimeout> | undefined; private saver: ReturnType<typeof setTimeout> | undefined;
  private store: Store; private api: Api; private now: () => number; private heard = new Set<() => void>();
  playing = false;
  constructor(store: Store, api: Api, now = Date.now) { this.store = store; this.api = api; this.now = now; this.state = Core.load(store, ""); this.closeStale(); }

  onChange(f: () => void) { this.heard.add(f); return () => { this.heard.delete(f); }; }
  private tell() { for (const f of this.heard) f(); }
  private keep(next: PracticeState, send = true) { this.state = next; Core.save(this.store, next, this.owner); if (send) this.syncSoon(); }

  subjects() { const n = new Map<string, number>(); for (const q of this.questions) n.set(q.subject, (n.get(q.subject) || 0) + 1); return [...n].sort((a, b) => a[0].localeCompare(b[0])); }
  topics(subject: string) { const n = new Map<string, number>(); for (const q of this.questions) if (q.subject === subject) n.set(q.topic, (n.get(q.topic) || 0) + 1); return [...n].sort((a, b) => a[0].localeCompare(b[0])); }
  find(id: string): Question | Snapshot | null { return this.byId.get(id) || this.state.bookmarks.find(q => q.id === id && q.stem && q.options?.length) || null; }
  labels(q: Question | Snapshot) { return "sourceLabel" in q ? [q.sourceLabel, q.reviewLabel] : [Bank.sourceLabel(q.source), Bank.reviewLabel(q.review)]; }
  get weak() { return Core.weakAreas(this.state.attempts); }
  get performance() { return Core.performance(this.state.attempts, { at: this.now() }); }
  get unsent() { return this.state.attempts.filter(a => !a.synced && !a.skipped).length; }

  /* A signed-in person's practice is kept apart from the phone's own, because phones are shared. */
  /* The phone's storage opens a moment after this object is made. */
  open() { this.state = Core.load(this.store, this.owner); this.closeStale(); }
  use(owner: string, plus = false) {
    this.signedIn = Boolean(owner); this.plus = plus;
    if (owner !== this.owner) { this.owner = owner; this.state = Core.load(this.store, owner); this.notice = ""; this.playing = false; this.closeStale(); this.tell(); }
    if (owner) void this.sync(); else this.link = "device";
  }
  setPlus(on: boolean) { this.plus = on; }
  /* Practice done before signing in, which the person may add to their account. */
  get guestSets() { return this.owner ? Core.load(this.store, "").attempts.length : 0; }
  takeGuest() { this.keep(Core.combine(this.state, Core.load(this.store, ""))); this.store.removeItem(Core.keyFor("")); this.tell(); }
  /* After signing out, an account's practice stays only if some of it was never sent. */
  forget(owner: string) { const left = Core.load(this.store, owner); if (!left.session && !left.attempts.some(a => !a.synced) && !Core.outboxSize(Core.outbox(left))) this.store.removeItem(Core.keyFor(owner)); }

  closeStale() {
    const session = this.state.session, how = Core.sessionStatus(session, this.now());
    if (!session || how === "none" || how === "active") return;
    if (how === "timeup" && Object.keys(session.answers).length) { this.finish(); this.notice = `Time ran out on “${session.label}” while you were away. The answers you had chosen were marked.`; return; }
    if (session.server && this.signedIn) void this.api("/practice/sessions/" + session.id, { method: "DELETE" }).catch(() => {});
    this.keep({ ...this.state, session: null }, false);
    this.notice = how === "expired" ? `“${session.label}” was closed because it had been left for more than a week.` : `Time ran out on “${session.label}” before any question was answered, so it was closed.`;
  }

  /* ---------- a set ---------- */
  async start({ mode = "set", ids, label = "", subject = "", topic = "", difficulty = "mixed", count = 10, seconds = 0, reasoningType = "all" }: Setup): Promise<Session | null | typeof LIMIT_REACHED> {
    const pool = ids ? ids.filter(id => this.find(id)) : Core.buildSet(this.questions, { subject, topic, difficulty, count, reasoningType, seed: crypto.getRandomValues(new Uint32Array(1))[0] }).questions.map(q => q.id);
    if (!pool.length) return null;
    /* The same daily allowance as the website. Going back over mistakes and bookmarks is free. */
    if ((mode === "set" || mode === "weak") && !Quota.tryUse("set", { storage: this.store, plus: this.plus, now: this.now() }).allowed) return LIMIT_REACHED;
    const name = label || topic || subject || "Mixed practice";
    let session = this.signedIn ? await this.startOnServer({ mode, label: name, subject, topic, difficulty, count, seconds, reasoningType, ...(ids ? { questionIds: pool } : {}) }) : null;
    session ??= Core.createSession({ id: crypto.randomUUID(), mode, label: name, subject, topic, questionIds: pool.slice(0, 100), seconds, at: this.now() });
    this.keep({ ...this.state, session }, false);
    return session;
  }
  /* The server's own sets count for the leaderboard. If it can't answer quickly the set starts on the phone instead. */
  private async startOnServer(body: Record<string, unknown>) {
    let late = false;
    const asked = this.api<{ now: number; session: Session }>("/practice/sessions", { method: "POST", body, timeout: 15_000 });
    asked.then(r => { if (late) void this.api("/practice/sessions/" + r.session.id, { method: "DELETE" }).catch(() => {}); }, () => {});
    const reply = await Promise.race([asked.catch(() => null), new Promise<null>(done => setTimeout(done, 5000, null))]);
    if (!reply) { late = true; return null; }
    return reply.session.questionIds.every(id => this.byId.has(id)) ? this.moved(reply.session, reply.now) : null;
  }
  private moved(s: Session, serverNow: number) {
    const by = this.now() - serverNow;
    return Core.normalizeSession({ ...s, server: true, startedAt: s.startedAt + by, updatedAt: s.updatedAt + by, endsAt: s.endsAt === null ? null : s.endsAt + by });
  }
  answer(id: string, option: number | null) { if (this.state.session) { this.keep({ ...this.state, session: Core.answerSession(this.state.session, id, option, this.now()) }, false); this.saveSession(); } }
  move(index: number) { if (this.state.session) { this.keep({ ...this.state, session: Core.moveSession(this.state.session, index, this.now()) }, false); this.saveSession(); } }
  private saveSession() {
    clearTimeout(this.saver);
    if (this.state.session?.server && this.signedIn) this.saver = setTimeout(() => { const s = this.state.session; if (s?.server) void this.api("/practice/sessions/" + s.id, { method: "PUT", body: { answers: s.answers, current: s.current } }).catch(() => {}); }, 1500); // kept on the phone; handing in sends everything
  }
  finish(): Attempt | null {
    const session = this.state.session;
    if (!session) return null;
    clearTimeout(this.saver);
    const { state, attempt } = Core.finishSession(this.state, session, session.questionIds.map(id => this.find(id)).filter(q => q !== null), this.now());
    /* Sets the server started are handed in through their own session, so its clock can confirm them. */
    this.keep(session.server && attempt ? { ...state, attempts: state.attempts.map(a => a.id === attempt.id ? { ...a, server: true } : a) } : state);
    return attempt;
  }
  abandon() { const s = this.state.session; if (!s) return; if (s.server && this.signedIn) void this.api("/practice/sessions/" + s.id, { method: "DELETE" }).catch(() => {}); this.keep({ ...this.state, session: null }, false); }

  /* ---------- bookmarks and mistakes ---------- */
  marked(id: string) { return this.state.bookmarks.some(q => q.id === id); }
  bookmark(id: string, on: boolean) { const q = this.find(id); if (q) this.keep(Core.setBookmark(this.state, "sourceLabel" in q ? q : Core.questionSnapshot(q, Bank), on, this.now())); }
  understood(id: string, on: boolean) { this.keep(Core.setUnderstood(this.state, id, on, this.now())); }

  /* ---------- keeping the account in step ---------- */
  private syncSoon() { clearTimeout(this.soon); if (this.signedIn) this.soon = setTimeout(() => void this.sync(), 700); }
  sync(): Promise<void> {
    clearTimeout(this.soon);
    if (!this.signedIn) return Promise.resolve();
    if (this.syncing) { this.again = true; return this.syncing; }
    this.link = "saving";
    this.syncing = this.run().finally(() => { this.syncing = null; this.tell(); if (this.again) { this.again = false; if (this.link !== "waiting") this.syncSoon(); } });
    return this.syncing;
  }
  private mark(id: string, change: Partial<Attempt>) { this.keep({ ...this.state, attempts: this.state.attempts.map(a => a.id === id ? { ...a, ...change } : a) }, false); }
  private async run() {
    const mine = this.owner;
    try {
      for (const a of this.state.attempts.filter(x => x.server && !x.synced)) {
        try { await this.api("/practice/sessions/" + a.id + "/submit", { method: "POST", body: { answers: Object.fromEntries(a.responses.filter(r => r.given !== null).map(r => [r.questionId, r.given])) } }); if (mine !== this.owner) return; this.mark(a.id, { synced: true }); }
        catch (error) { if ((error as ApiError).status !== 404 || mine !== this.owner) throw error; this.mark(a.id, { server: false }); }
      }
      const box = Core.outbox(this.state), some = Core.outboxSize(box) > 0, remote = await this.api<Remote>(some ? "/practice/sync" : "/practice", some ? { method: "POST", body: box } : {});
      if (mine !== this.owner) return;
      const next = Core.mergeServer(this.state, remote, { sent: some ? box : null, resolve: id => { const q = this.byId.get(id); return q ? Core.questionSnapshot(q, Bank) : null; } });
      this.keep(this.adopt(next, remote), false);
      this.link = "account";
      if (Core.outboxSize(Core.outbox(this.state)) > 0) this.again = true;
    } catch (error) { if (mine === this.owner) this.link = [404, 503].includes((error as ApiError).status) ? "device" : "waiting"; }
  }
  /* Picks up a set started on another device. */
  private adopt(next: PracticeState, remote: Remote): PracticeState {
    const theirs = remote.session;
    if (next.session && next.attempts.some(a => a.id === next.session!.id)) next = { ...next, session: null };
    if (!theirs || !theirs.questionIds.every(id => this.byId.has(id)) || next.attempts.some(a => a.id === theirs.id)) return next;
    const moved = this.moved(theirs, remote.now);
    return moved && (!next.session || (!this.playing && next.session.id === moved.id && moved.updatedAt > next.session.updatedAt + 3000)) ? { ...next, session: moved } : next;
  }
}
