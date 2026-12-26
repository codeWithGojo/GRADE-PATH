/* Small things kept on the phone: settings, saved copies for offline reading, practice, and answers that haven't been sent yet.
   Reading is instant because everything is held in memory; writing goes to the phone straight away. The sign-in token is never here (native.ts). */
export interface Backend { keys(): Promise<string[]>; get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; remove(key: string): Promise<void> }

export class Store {
  private held = new Map<string, string>();
  private writes = new Map<string, Promise<void>>();
  private backend: Backend;
  /* False once the phone refused to save something, so a screen can say so. */
  sound = true;
  constructor(backend: Backend) { this.backend = backend; }

  async open() {
    try { await Promise.all((await this.backend.keys()).map(async key => { const value = await this.backend.get(key); if (value !== null) this.held.set(key, value); })); }
    catch { this.sound = false; }
  }
  /* Writes to one key happen in order, so an older value can't land on top of a newer one. */
  private queue(key: string, work: () => Promise<void>) {
    const next = (this.writes.get(key) || Promise.resolve()).then(work).then(() => { this.sound = true; }, () => { this.sound = false; });
    this.writes.set(key, next);
    void next.then(() => { if (this.writes.get(key) === next) this.writes.delete(key); });
  }
  keys(prefix = "") { return [...this.held.keys()].filter(k => k.startsWith(prefix)); }
  getItem(key: string) { return this.held.get(key) ?? null; }
  setItem(key: string, value: string) { if (this.held.get(key) === value) return; this.held.set(key, value); this.queue(key, () => this.backend.set(key, value)); }
  removeItem(key: string) { if (this.held.delete(key)) this.queue(key, () => this.backend.remove(key)); }
  read<T>(key: string, otherwise: T): T { try { const text = this.held.get(key); return text === undefined ? otherwise : JSON.parse(text) as T; } catch { return otherwise; } }
  write(key: string, value: unknown) { this.setItem(key, JSON.stringify(value)); }
  /* Resolves when everything given so far is on the phone. */
  async flush() { while (this.writes.size) await Promise.all(this.writes.values()); }
}

/* Saved copies of what was last read, so a screen opens at once and still opens with no internet. The oldest go first. */
const MOST = 60, LARGEST = 400_000;
export interface Kept<T> { at: number; data: T }
export class Copies {
  private store: Store;
  constructor(store: Store) { this.store = store; }
  read<T>(owner: string, path: string) { return this.store.read<Kept<T> | null>(`copy:${owner}:${path}`, null); }
  write(owner: string, path: string, data: unknown, at = Date.now()) {
    const text = JSON.stringify({ at, data });
    if (text.length > LARGEST) return;
    this.store.setItem(`copy:${owner}:${path}`, text);
    const keys = this.store.keys("copy:");
    if (keys.length > MOST) for (const { key } of keys.map(key => ({ key, at: this.store.read<Kept<unknown> | null>(key, null)?.at || 0 })).sort((a, b) => a.at - b.at).slice(0, keys.length - MOST)) this.store.removeItem(key);
  }
  drop(owner: string) { for (const key of this.store.keys(`copy:${owner}:`)) this.store.removeItem(key); }
}
