/* The parts of GradePath's existing web modules that the app uses. The app bundles the same files the website runs
   (practice-centre-core.js, bank.js, bank-content.js, quota.js, core.js, cbt.js), so marking and rules can't drift apart. */
declare module "@gradepath/practice" {
  type Attempt = import("./types.ts").Attempt;
  type Performance = import("./types.ts").Performance;
  type PracticeState = import("./types.ts").PracticeState;
  type Question = import("./types.ts").Question;
  type Session = import("./types.ts").Session;
  type Snapshot = import("./types.ts").Snapshot;
  type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void };
  type Outbox = { attempts: { id: string }[]; bookmarks: { id: string; on: boolean }[]; reviews: { id: string; understood: boolean }[] };
  const core: {
    bankQuestions(content: unknown, bank: unknown): Question[];
    load(store: Store, owner?: string): PracticeState;
    save(store: Store, state: PracticeState, owner?: string): boolean;
    keyFor(owner: string): string;
    emptyState(): PracticeState;
    buildSet(questions: Question[], options: { subject?: string; topic?: string; count?: number; difficulty?: string; reasoningType?: string; seed?: number }): { questions: Question[]; available: number };
    createSession(input: { id: string; mode?: string; label?: string; subject?: string; topic?: string; questionIds: string[]; seconds?: number; at?: number; server?: boolean }): Session;
    normalizeSession(value: unknown): Session | null;
    sessionStatus(session: Session | null, at?: number): "none" | "active" | "timeup" | "expired";
    answerSession(session: Session, questionId: string, option: number | null, at?: number): Session;
    moveSession(session: Session, index: number, at?: number): Session;
    finishSession(state: PracticeState, session: Session, questions: (Question | Snapshot)[], at?: number): { state: PracticeState; attempt: Attempt | null };
    setBookmark(state: PracticeState, question: Snapshot, on: boolean, at?: number): PracticeState;
    setUnderstood(state: PracticeState, id: string, understood: boolean, at?: number): PracticeState;
    questionSnapshot(question: Question, bank: unknown): Snapshot;
    outbox(state: PracticeState): Outbox;
    outboxSize(box: Outbox): number;
    mergeServer(state: PracticeState, remote: unknown, options: { sent?: Outbox | null; resolve?: (id: string) => Snapshot | null }): PracticeState;
    combine(state: PracticeState, other: PracticeState): PracticeState;
    performance(attempts: Attempt[], options?: { at?: number; days?: number; minimum?: number }): Performance;
    weakAreas(attempts: Attempt[]): { subject: string; topic: string; total: number; correct: number; accuracy: number }[];
  };
  export default core;
}
declare module "@gradepath/bank" {
  const bank: { richHtml(value: unknown): string; sourceLabel(source: unknown): string; reviewLabel(review: unknown): string };
  export default bank;
}
declare module "@gradepath/bank-content" { const content: unknown; export default content; }
declare module "@gradepath/quota" {
  type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void };
  const quota: { tryUse(kind: "mock" | "set", options: { storage: Store; plus?: boolean; now?: number }): { allowed: boolean; used: number; limit: number } };
  export default quota;
}
declare module "@gradepath/core" {
  const core: { normalizeState(value: unknown): { scale: 4 | 5; semesters: unknown[] }; overall(state: unknown): { units: number; gpa: number | null } };
  export default core;
}
declare const __API__: string;       // where GradePath is, "" for the same place (development in a browser)
declare const __SITE__: string;      // the public website, for links people can open
declare const __VERSION__: string;
declare const __IOS_STORE__: string;
declare const __FROM_WEBSITE__: boolean; // this copy is the APK on the website, so its updates are there and not in Google Play
declare module "*.svg" { const url: string; export default url; }
declare module "*.css";
