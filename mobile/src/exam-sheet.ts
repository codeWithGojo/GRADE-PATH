/* The answers of one school mock. The clock and the marking are the server's. Every choice is written to the phone before it is sent and
   stays there until the server says it has it, so a dropped connection, a dead battery or a closed app loses nothing. Repeats count once. */
import type { Answers, Choice, Finished, Paper, Saved } from "./types.ts";
import type { Store } from "./store.ts";

export type Send = (answers: Answers, submit: boolean) => Promise<Saved | Finished>;
export interface Waiting { student: string; mock: string; title: string; answers: Answers; endsAt: number }
export const waitingKey = (owner: string, student: string, mock: string) => `exam:${owner}:${student}:${mock}`;
const lateKey = (key: string) => key.replace(/^exam:/, "exam-late:");
/* How many answers reached GradePath too late to count, so the result page can say so. */
export const lateAnswers = (store: Store, key: string) => store.read<number>(lateKey(key), 0);

/* Sends what is waiting. Returns the server's reply and forgets only what the server has now seen. */
async function deliver(store: Store, key: string, send: Send, submit: boolean, now: () => number) {
  const held = store.read<Waiting | null>(key, null), batch = { ...(held?.answers || {}) };
  const reply = await send(batch, submit), rest = store.read<Waiting | null>(key, null), left: Answers = {};
  for (const [id, choice] of Object.entries(rest?.answers || {})) if (!(id in batch) || batch[id] !== choice) left[id] = choice;
  if (reply.finished) {
    const missed = held && now() > held.endsAt + 1500 ? new Set([...Object.keys(batch), ...Object.keys(left)]).size : Object.keys(left).length;
    if (missed) store.write(lateKey(key), missed);
    store.removeItem(key);
  } else if (rest) Object.keys(left).length ? store.write(key, { ...rest, answers: left, endsAt: now() + reply.leftMs }) : store.removeItem(key);
  return reply;
}

export class ExamSheet {
  readonly answers: Record<string, number>;
  readonly key: string;
  endsAt: number;
  finished: Finished | null = null;
  private busy: Promise<unknown> | null = null;
  private store: Store; private send: Send; private now: () => number; private about: { student: string; mock: string; title: string };
  constructor({ paper, store, key, send, about, now = Date.now }: { paper: Paper; store: Store; key: string; send: Send; about: { student: string; mock: string; title: string }; now?: () => number }) {
    this.store = store; this.key = key; this.send = send; this.now = now; this.about = about;
    this.answers = { ...paper.answers }; this.endsAt = now() + paper.leftMs;
    const known = new Set(paper.subjects.flatMap(s => s.questions.map(q => q.id)));
    for (const [id, choice] of Object.entries(this.waiting)) if (known.has(id)) { if (choice === null) delete this.answers[id]; else this.answers[id] = choice; }
    if (Object.keys(this.waiting).length) store.write(key, { ...about, answers: this.waiting, endsAt: this.endsAt });
  }
  get waiting(): Answers { return this.store.read<Waiting | null>(this.key, null)?.answers || {}; }
  get unsent() { return Object.keys(this.waiting).length; }
  get left() { return Math.max(0, this.endsAt - this.now()); }
  choose(id: string, choice: Choice) {
    if (this.finished) return;
    if (choice === null) delete this.answers[id]; else this.answers[id] = choice;
    this.store.write(this.key, { ...this.about, answers: { ...this.waiting, [id]: choice }, endsAt: this.endsAt });
  }
  /* One request at a time. Handing in waits its turn, and handing in twice gives the first result again. */
  async push(submit = false): Promise<Finished | Saved | null> {
    if (this.finished) return this.finished;
    if (this.busy) { if (!submit) return null; await this.busy.catch(() => {}); if (this.finished) return this.finished; }
    const work = deliver(this.store, this.key, this.send, submit, this.now);
    this.busy = work;
    try { const reply = await work; if (reply.finished) this.finished = reply; else this.endsAt = this.now() + reply.leftMs; return reply; }
    finally { if (this.busy === work) this.busy = null; }
  }
}

/* When the connection returns and the exam isn't on the screen: sends whatever is still on the phone. */
export async function resend(store: Store, owner: string, sender: (w: Waiting) => Send, busy: (key: string) => boolean, now = Date.now) {
  let sent = 0;
  for (const key of store.keys(`exam:${owner}:`)) {
    const held = store.read<Waiting | null>(key, null);
    if (!held || busy(key)) continue;
    try { await deliver(store, key, sender(held), false, now); sent += Object.keys(held.answers).length; }
    catch (error) { if ([0, 401, 429].includes((error as { status?: number }).status ?? 0)) break; } // kept, and tried again next time
  }
  return sent;
}
