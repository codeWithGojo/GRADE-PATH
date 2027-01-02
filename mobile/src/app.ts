/* What every screen shares: storage, the connection to GradePath, who is signed in, and moving between screens. */
import { Capacitor, CapacitorHttp } from "@capacitor/core";
import * as phone from "./native.ts";
import { ApiError, createApi, type Transport } from "./api.ts";
import { Copies, Store, type Backend, type Kept } from "./store.ts";
import { Practice } from "./practice.ts";
import type { Account, Billing, Centre, Children, Linked, School, SignIn, Status } from "./types.ts";
import { ago, button, fill, h, icon, iconButton, note, said, skeleton, toast, type Child, type IconName } from "./ui.ts";

const preferences: Backend = {
  keys: async () => (await phone.Preferences.keys()).keys, get: async key => (await phone.Preferences.get({ key })).value,
  set: (key, value) => phone.Preferences.set({ key, value }), remove: key => phone.Preferences.remove({ key })
};
export const store = new Store(preferences), copies = new Copies(store);

/* On a phone, requests go through the phone's own network code, so no other website's pages are involved. */
const transport: Transport = async ({ method, url, headers, body, timeout }) => {
  if (Capacitor.isNativePlatform()) { const r = await CapacitorHttp.request({ method, url, headers, data: body === undefined ? undefined : JSON.parse(body), connectTimeout: 15_000, readTimeout: timeout }); return { status: r.status, data: r.data }; }
  const r = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(timeout), credentials: "omit" }); return { status: r.status, data: await r.text() };
};
let token: string | null = null;
export const api = createApi({ base: __API__, transport, token: () => token, expired: () => void ended(), online: phone.online });
export const practice = new Practice(store, api);

/* ---------- who is using the app ---------- */
export type Kind = "student" | "teacher" | "admin" | "parent" | "invigilator";
export interface Place { kind: Kind; id: string; name: string; text: string }
export const me: { account: Account | null; status: Status | null; places: Place[]; place: Place; linked: Linked[]; expired: string } = { account: null, status: null, places: [], place: { kind: "student", id: "", name: "Study", text: "Notes and practice" }, linked: [], expired: "" };
const STUDY = me.place;
export const owner = () => me.account?.id || "";
export const plus = () => Boolean(me.account?.billing?.active);
const placeKey = (p: Place) => p.kind + ":" + p.id;

/* Reads something, showing what was saved last time if there is no answer. */
export async function get<T>(path: string): Promise<Kept<T>> {
  if (path.startsWith("notes:")) return { at: Date.now(), data: await (await fetch("notes/" + path.slice(6) + ".json")).json() as T }; // the notes are inside the app
  const who = owner();
  try { const data = await api<T>(path); copies.write(who, path, data); return { at: Date.now(), data }; }
  catch (error) { const saved = (error as ApiError).status === 0 || (error as ApiError).status >= 500 ? copies.read<T>(who, path) : null; if (saved) return saved; throw error; }
}

/* Where this account belongs: their own study, schools they learn or work at, children, and CBT centres. The server answers each one for itself. */
async function findPlaces(quick = false): Promise<void> {
  const read = async <T>(path: string) => (quick && copies.read<T>(owner(), path)) || get<T>(path);
  const none = async <T>(path: string, otherwise: T) => { try { return (await read<T>(path)).data; } catch (error) { if ([403, 404, 503].includes((error as ApiError).status)) return otherwise; throw error; } };
  if (!me.status?.schoolsOpen) { me.places = [STUDY]; me.linked = []; return; }
  const [mine, schools, family, centres] = await Promise.all([none<{ students: Linked[] }>("/student", { students: [] }), none<{ schools: School[] }>("/schools", { schools: [] }), none<Partial<Children>>("/guardian/children", {}), none<{ centres: Centre[] }>("/centres", { centres: [] })]);
  const places: Place[] = [];
  for (const s of schools.schools.filter(s => s.status === "active")) {
    let leads = s.roles.some(r => r === "owner" || r === "admin");
    if (!leads) try { leads = (await read<{ permissions: string[] }>("/schools/" + s.id + "/dashboard")).data.permissions.length > 0; } catch { /* treated as a teacher until the school answers; the server still decides everything */ }
    places.push({ kind: leads ? "admin" : "teacher", id: s.id, name: s.name, text: leads ? "School office" : "Teacher" });
    if (leads && s.roles.includes("teacher")) places.push({ kind: "teacher", id: s.id, name: s.name, text: "Teacher" });
  }
  me.linked = mine.students;
  for (const s of mine.students) places.push({ kind: "student", id: s.studentId, name: s.school, text: "Student" + (s.className ? ", " + s.className : "") });
  if (family.children?.length || family.pending?.length) places.push({ kind: "parent", id: "", name: "My children", text: "Parent or guardian" });
  for (const c of centres.centres.filter(c => c.status === "approved" && ["invigilator", "manager", "owner"].includes(c.role))) places.push({ kind: "invigilator", id: c.id, name: c.name, text: "CBT centre" });
  if (!mine.students.length) places.push(STUDY);
  me.places = places;
}
function settle() {
  const last = store.getItem("place:" + owner());
  me.place = me.places.find(p => placeKey(p) === last) || me.places[0] || STUDY;
  practice.use(owner(), plus());
}
export function choosePlace(p: Place) { store.setItem("place:" + owner(), placeKey(p)); me.place = p; start(); }
export async function refreshPlaces() { await findPlaces(); settle(); }

/* What was opened from saved copies, checked with the server. The screen changes only if this person no longer belongs where they are. */
export async function updatePlaces() {
  const at = placeKey(me.place); await findPlaces();
  const still = me.places.find(p => placeKey(p) === at);
  if (still) me.place = still; else { settle(); start(); }
}

export async function openSession() {
  practice.open();
  const saved = await phone.readToken();
  if (!saved) return;
  if (saved.expires < Date.now()) { me.expired = store.read<Account | null>("account", null)?.email || ""; await phone.dropToken(); return; }
  token = saved.token; me.account = store.read<Account | null>("account", null); me.status = store.read<Status | null>("status", null);
  if (me.account) { await findPlaces(true).catch(() => {}); settle(); } // opens from saved copies at once; updatePlaces asks again afterwards
}
export async function checkStatus() {
  const status = await api<Status>("/status");
  if (token && !status.account) { await ended(); return; }
  take(status);
}
function take(status: Status) { me.status = status; me.account = status.account; const { account, ...rest } = status; store.write("status", { ...rest, account: null }); if (account) store.write("account", account); practice.setPlus(plus()); }
/* What the server said about Plus after checking a payment. */
export function setBilling(b: Billing) { if (!me.account) return; me.account = { ...me.account, billing: b }; store.write("account", me.account); practice.setPlus(plus()); }
export async function signIn(path: "/login" | "/register", body: Record<string, string>) {
  const reply = await api<SignIn>(path, { method: "POST", body });
  if (!reply.session?.token) throw new Error("This GradePath server can't sign the app in yet. Use the website for now.");
  await phone.saveToken(reply.session);
  token = reply.session.token; me.expired = ""; take(reply);
  await findPlaces().catch(() => { me.places = [STUDY]; }); settle();
}
/* The server ended this session: a password change, signing out everywhere, or two weeks. Unsent work stays for the next sign-in. */
async function ended() {
  if (!token || going) return;
  me.expired = me.account?.email || ""; await leave(false);
}
/* wipe: also take away this person's saved copies and files, as signing out must on a shared phone. Unsent answers are never taken away. */
async function leave(wipe: boolean) {
  const who = owner(); token = null; me.account = null; me.places = []; me.linked = []; me.place = STUDY;
  await phone.dropToken(); store.removeItem("account"); practice.use("");
  if (who && wipe) { copies.drop(who); practice.forget(who); for (const key of store.keys("downloads:" + who)) store.removeItem(key); await phone.dropFiles(who); }
  await phone.setReminders([]); await store.flush(); start();
}
export const unsentCount = () => { const who = owner(); return store.keys(`exam:${who}:`).length + store.keys(`draft:${who}:`).length + (who ? practice.unsent : 0); };
let going = false;
/* gone: the account itself has just been deleted, so there is nothing left to sign out of. */
export async function signOut(everywhere = false, gone = false) {
  going = true; // a refusal while signing out must not count as an expired session, which keeps the saved copies
  try {
    if (gone) { /* nothing to tell the server */ } else if (everywhere) await api("/account/sign-out-everywhere", { method: "POST" }); else await api("/logout", { method: "POST", timeout: 6000 }).catch(() => {}); store.removeItem("guest"); // with no internet the token is still removed from this phone
    await leave(true);
  } finally { going = false; }
}

/* ---------- screens ---------- */
export interface View { title: string; el: HTMLElement; actions?: Node[]; bare?: boolean; big?: Node; show?(): void; hide?(): void; leaving?(): Promise<boolean> }
export interface Tab { id: string; title: string; icon: IconName; view: () => View; badge?: () => number }
let tabs: Tab[] = [], tab = "", stacks = new Map<string, View[]>(), begin: () => void = () => {};
const root = document.getElementById("app")!, offline = h("div", { class: "offline", role: "status", hidden: true }, icon("offline", 18), h("span", {}, "No connection. Showing what's saved on this phone."));
const scrolls = new WeakMap<View, number>();
let current: View | null = null, main: HTMLElement | null = null, nav: HTMLElement | null = null;

export const setStart = (f: () => void) => { begin = f; };
export const start = () => begin();
export function openTabs(list: Tab[], first = list[0].id) { for (const s of stacks.values()) s.at(-1)?.hide?.(); current = null; tabs = list; stacks = new Map(); tab = ""; toTab(first); }
export function openAlone(view: View) { current?.hide?.(); current = null; tabs = []; stacks = new Map([["", [view]]]); tab = ""; draw(); }
const stack = () => { let s = stacks.get(tab); if (!s) { s = [tabs.find(t => t.id === tab)!.view()]; stacks.set(tab, s); } return s; };
/* Reads the screen in front again, after something was sent in the background. */
export const again = () => current?.show?.();
export function toTab(id: string) {
  if (!tabs.some(t => t.id === id)) return false;
  if (id === tab) { const s = stack(); if (s.length > 1) { s.splice(1); draw(); } else main?.scrollTo({ top: 0, behavior: "smooth" }); return true; }
  tab = id; draw(); return true;
}
export function go(view: View) { stack().push(view); draw(); }
export function swapView(view: View) { stack().splice(-1, 1, view); draw(); }
export async function back() {
  const s = stack(), top = s.at(-1)!;
  if (top.leaving && !await top.leaving()) return true;
  if (s.length > 1) { s.pop(); draw(true); return true; }
  if (tabs.length && tab !== tabs[0].id) { toTab(tabs[0].id); return true; }
  return false;
}
function draw(returning = false) {
  const view = stack().at(-1)!, deep = stack().length > 1;
  if (current && main) { scrolls.set(current, main.scrollTop); if (current !== view) current.hide?.(); }
  const was = current; current = view;
  main = h("main", { class: "screen" + (view.bare ? " bare" : ""), id: "main" }, view.el);
  const title = h("h1", { tabIndex: -1 }, view.title);
  const bar = view.bare ? null : h("header", { class: "bar-top" + (deep ? " deep" : "") }, deep ? iconButton("back", "Back", () => void back()) : null, title, h("div", { class: "bar-end" }, view.actions));
  nav = tabs.length && !view.bare && !deep ? h("nav", { class: "tabs", "aria-label": "Main" }) : null;
  fill(root, bar, view.big ?? null, offline, main, nav); drawTabs();
  main.scrollTop = scrolls.get(view) || 0; pull(main, view);
  root.dataset.way = was === null || was === view ? "" : returning ? "back" : "on";
  if (was !== null) title.focus({ preventScroll: true });
  view.show?.();
}
export function drawTabs() { if (nav) fill(nav, tabs.map(t => { const n = t.badge?.() || 0; return h("button", { type: "button", class: "tab", "aria-current": t.id === tab ? "page" : undefined, onclick: () => toTab(t.id) }, h("span", { class: "tab-icon" }, icon(t.icon, 24), n ? h("span", { class: "badge" }, n > 9 ? "9+" : String(n)) : null), h("span", {}, t.title), n ? h("span", { class: "sr" }, ", " + n + " new") : null); })); }
/* Pull down at the top of a screen to read it again. */
function pull(el: HTMLElement, view: View) {
  if (!view.show || view.bare) return;
  let from = -1, far = 0; const mark = h("div", { class: "pull", "aria-hidden": "true" }, icon("swap", 20)); el.prepend(mark);
  el.addEventListener("touchstart", e => { from = el.scrollTop <= 0 ? e.touches[0].clientY : -1; far = 0; }, { passive: true });
  el.addEventListener("touchmove", e => { if (from < 0) return; far = Math.min(90, (e.touches[0].clientY - from) / 2.5); mark.style.height = Math.max(0, far) + "px"; mark.dataset.on = String(far > 55); }, { passive: true });
  el.addEventListener("touchend", () => { mark.style.height = ""; if (from >= 0 && far > 55) view.show?.(); from = -1; });
}
export function showConnection() { offline.hidden = phone.online(); }

/* A screen fed by the server: a skeleton first time, the saved copy at once after that, then the newest. */
export function live<T>(path: string | (() => string), render: (data: T, reload: () => Promise<void>) => Node | Node[], { rows = 4, refused }: { rows?: number; /* What to show instead when the server says this isn't for them. */ refused?: () => Node } = {}) {
  const el = h("div", { class: "stack live", "aria-busy": "true" }); let shown = "", turn = 0;
  const at = () => typeof path === "string" ? path : path();
  const put = (kept: Kept<T>, stale: boolean) => {
    const text = JSON.stringify(kept.data) + stale;
    if (text === shown) return; shown = text;
    fill(el, stale && Date.now() - kept.at > 120_000 ? h("p", { class: "saved-at" }, "Saved " + ago(kept.at)) : null, render(kept.data, load));
  };
  async function load() {
    const mine = ++turn, saved = copies.read<T>(owner(), at());
    el.setAttribute("aria-busy", "true");
    if (!shown) saved ? put(saved, false) : fill(el, skeleton(rows));
    try { const fresh = await get<T>(at()); if (mine === turn) put(fresh, fresh.at < Date.now() - 5000); }
    catch (error) { if (mine !== turn) return; if (refused && (error as ApiError).status === 403) fill(el, refused()); else if (shown) toast(said(error), "bad"); else fill(el, note((error as ApiError).status === 0 ? "warn" : "bad", h("p", {}, said(error))), button("Try again", () => void load())); }
    finally { if (mine === turn) el.removeAttribute("aria-busy"); }
  }
  return { el, load, again: () => { shown = ""; return load(); } };
}
export const page = (title: string, ...children: Child[]): View => ({ title, el: h("div", { class: "stack" }, ...children) });
