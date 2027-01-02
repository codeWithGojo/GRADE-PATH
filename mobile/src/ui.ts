/* The app's building blocks. Text always goes in as text, so nothing a school or student typed can run as code. */
import Bank from "@gradepath/bank";

export type Child = Node | string | number | null | undefined | false | Child[];
export type Props = Record<string, unknown> & { onclick?: (e: MouseEvent) => void };
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") el.className = String(value);
    else if (key.startsWith("on") || ["value", "checked", "disabled", "hidden", "tabIndex", "indeterminate"].includes(key)) (el as unknown as Record<string, unknown>)[key] = value;
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  add(el, children);
  return el;
}
export function add(el: Element, children: Child[]) { for (const c of children.flat(Infinity as 1) as Child[]) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c)); return el; }
export const fill = (el: Element, ...children: Child[]) => { el.replaceChildren(); add(el, children); };
/* Question text with maths and underlining. richHtml escapes everything else. */
export function rich<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, props: Props = {}) { const el = h(tag, props); el.innerHTML = Bank.richHtml(text); return el; }

const ICONS = {
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z", book: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 21H20v-3M8.5 7.5h7", target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 12v.01", exam: "M7 3h10v18H7zM10 8h4M10 12h4M10 16h2",
  user: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0", people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6.5 6.5 0 0 1 3.5 5.5", teach: "M3 5h18v11H3zM8 20h8M12 16v4M7 9h6M7 12h4", bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
  results: "M4 20V4M4 20h16M8 16v-5M13 16V7M18 16V9", money: "M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 9v6M18 9v6", papers: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6", talk: "M4 5h16v11H10l-5 4v-4H4z", school: "M3 21h18M5 21V10l7-6 7 6v11M10 21v-5h4v5", megaphone: "M4 10v4h3l9 5V5L7 10zM19 9a4 4 0 0 1 0 6", clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2",
  approve: "M5 4h14v16H5zM8.5 12l2.5 2.5 4.5-5", growth: "M3 17l6-6 4 4 8-9M15 6h6v6", calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5", settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4M8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4", bookmark: "M6 3h12v18l-6-4.5L6 21z", trophy: "M8 4h8v6a4 4 0 0 1-8 0zM8 6H4a4 4 0 0 0 4 4M16 6h4a4 4 0 0 1-4 4M12 14v4M8 21h8M9 18h6",
  next: "M9 5l7 7-7 7", back: "M15 5l-7 7 7 7", close: "M6 6l12 12M18 6L6 18", grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z", flag: "M6 21V4h11l-2 4 2 4H6", camera: "M4 8h4l1.5-3h5L16 8h4v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7", file: "M6 3h8l4 4v14H6zM14 3v4h4", link: "M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1", share: "M12 15V4M8 7l4-4 4 4M5 12v8h14v-8",
  offline: "M3 3l18 18M8.5 15.5a5 5 0 0 1 7 0M5 12a10 10 0 0 1 4-2.4M19 12a10 10 0 0 0-5-2.8M12 19v.01", lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3", success: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M8 12l3 3 5-6", error: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v6M12 16.5v.01", info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 11v6M12 7.5v.01", swap: "M7 7h12l-3-3M17 17H5l3 3", search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M20 20l-4-4", down: "M12 4v11M8 11l4 4 4-4M5 20h14", out: "M14 4h5v16h-5M10 8l-4 4 4 4M6 12h9"
};
export type IconName = keyof typeof ICONS;
export function icon(name: IconName, size = 22) {
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, String(v));
  path.setAttribute("d", ICONS[name]); svg.append(path); return svg;
}

/* ---------- buttons and messages ---------- */
type Look = "primary" | "plain" | "quiet" | "danger";
export const button = (text: string, onclick: (e: MouseEvent) => void, look: Look = "plain", name?: IconName) => h("button", { type: "button", class: "btn " + look, onclick }, name ? icon(name, 20) : null, h("span", {}, text));
export const iconButton = (name: IconName, label: string, onclick: (e: MouseEvent) => void, props: Props = {}) => h("button", { type: "button", class: "icon-btn", "aria-label": label, onclick, ...props }, icon(name, 24));

const tray = h("div", { class: "toasts", role: "status", "aria-live": "polite" });
export function toast(text: string, tone: "good" | "bad" | "info" = "info") {
  if (!tray.isConnected) document.body.append(tray);
  const el = h("div", { class: "toast " + tone }, icon(tone === "good" ? "success" : tone === "bad" ? "error" : "info", 20), h("span", {}, text));
  tray.replaceChildren(el); setTimeout(() => el.remove(), tone === "bad" ? 6000 : 3500);
}
export const said = (error: unknown) => error instanceof Error && error.message ? error.message : "That didn't work. Try again.";
/* Runs one action from a button: it can't be pressed twice, shows it is working, and a problem is said out loud. */
export async function act(e: { currentTarget: EventTarget | null } | null, work: () => Promise<unknown>, done = ""): Promise<boolean> {
  const el = e?.currentTarget instanceof HTMLButtonElement ? e.currentTarget : null;
  if (el?.getAttribute("aria-busy") === "true") return false;
  el?.setAttribute("aria-busy", "true");
  try { await work(); if (done) toast(done, "good"); return true; } catch (error) { toast(said(error), "bad"); return false; }
  finally { el?.removeAttribute("aria-busy"); }
}

/* A sheet that slides up. Back, Escape and tapping outside close it. */
const sheets: (() => void)[] = [];
export const closeSheet = () => { const last = sheets.at(-1); last?.(); return Boolean(last); };
export function sheet(title: string, build: (close: () => void) => Child, onclose?: () => void) {
  const before = document.activeElement as HTMLElement | null, id = "sheet-" + sheets.length;
  const close = () => { if (!shade.isConnected) return; sheets.splice(sheets.indexOf(close), 1); shade.remove(); before?.focus?.({ preventScroll: true }); onclose?.(); };
  const box = h("section", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-labelledby": id, tabIndex: -1 }, h("div", { class: "grab", "aria-hidden": "true" }), h("div", { class: "sheet-head" }, h("h2", { id }, title), iconButton("close", "Close", close)));
  const shade = h("div", { class: "shade", onclick: e => { if (e.target === shade) close(); } }, box);
  shade.onkeydown = e => {
    if (e.key === "Escape") { e.stopPropagation(); close(); }
    if (e.key !== "Tab") return;
    const stops = [...box.querySelectorAll<HTMLElement>("button:not([disabled]),input,select,textarea,a[href],[tabindex='0']")], first = stops[0], last = stops.at(-1);
    if (e.shiftKey && (document.activeElement === first || document.activeElement === box)) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  };
  sheets.push(close); add(box, [build(close)]); document.body.append(shade); box.focus({ preventScroll: true });
  return close;
}
export function ask(title: string, text: string, yes: string, { danger = false, no = "Cancel" } = {}): Promise<boolean> {
  return new Promise(resolve => {
    let answer = false;
    sheet(title, close => [h("p", {}, text), h("div", { class: "stack" }, button(yes, () => { answer = true; close(); }, danger ? "danger" : "primary"), button(no, close))], () => resolve(answer));
  });
}

/* ---------- layout ---------- */
export const card = (...children: Child[]) => h("section", { class: "card" }, ...children);
export const section = (title: string, ...children: Child[]) => h("section", { class: "section" }, h("h2", {}, title), ...children);
export const small = (...children: Child[]) => h("small", {}, ...children);
export type Tone = "good" | "warn" | "bad" | "info" | "plain";
export const tag = (text: string, tone: Tone = "plain") => h("span", { class: "tag " + tone }, text);
export const note = (tone: Tone, ...children: Child[]) => h("div", { class: "note " + tone, role: tone === "bad" ? "alert" : undefined }, icon(tone === "good" ? "success" : tone === "plain" || tone === "info" ? "info" : "error", 20), h("div", {}, ...children));
export const empty = (name: IconName, title: string, text: string, action?: Node) => h("div", { class: "empty" }, h("span", { class: "empty-icon" }, icon(name, 28)), h("strong", {}, title), h("p", {}, text), action);
export interface Row { title: Child; text?: Child; end?: Child; icon?: IconName; onclick?: (e: MouseEvent) => void }
export function row({ title, text, end, icon: name, onclick }: Row) {
  const inside = [name ? h("span", { class: "row-icon" }, icon(name, 20)) : null, h("span", { class: "row-main" }, h("span", { class: "row-title" }, title), text ? h("span", { class: "row-text" }, text) : null), end ? h("span", { class: "row-end" }, end) : null, onclick ? h("span", { class: "row-next" }, icon("next", 18)) : null];
  return onclick ? h("button", { type: "button", class: "row", onclick }, ...inside) : h("div", { class: "row" }, ...inside);
}
export const list = (rows: Child[]) => h("div", { class: "list" }, ...rows);
export const stat = (label: string, value: Child, text?: Child) => h("div", { class: "stat" }, h("span", { class: "stat-label" }, label), h("strong", {}, value), text ? small(text) : null);
export const stats = (...items: Child[]) => { const shown = items.filter(Boolean) as HTMLElement[]; return h("div", { class: "stats" + (shown.length === 3 && shown.every(s => (s.textContent || "").length < 30 && (s.querySelector("strong")?.textContent || "").length < 7) ? " three" : "") }, ...shown); };
/* A plain length for a percentage. The number is always written beside it. */
export const bar = (percent: number, label: string, tone: Tone = "info") => { const fillIn = h("span", { class: tone }); fillIn.style.width = Math.max(0, Math.min(100, percent)) + "%"; return h("div", { class: "bar", role: "img", "aria-label": label }, fillIn); };
export const measure = (name: string, percent: number, text: string, tone?: Tone) => h("div", { class: "measure" }, h("div", {}, h("span", {}, name), h("span", { class: "num" }, text)), bar(percent, name + ": " + text, tone ?? (percent >= 65 ? "good" : percent >= 50 ? "info" : "warn")));
export const skeleton = (rows = 4) => h("div", { class: "skeletons", "aria-hidden": "true" }, Array.from({ length: rows }, () => h("div", { class: "skeleton" })));
export const more = (title: string, ...children: Child[]) => h("details", { class: "more" }, h("summary", {}, title), h("div", {}, ...children));

/* ---------- forms ---------- */
let ids = 0;
export function field(label: string, input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, help = "") {
  input.id ||= "f" + ++ids; const helpId = input.id + "-help";
  if (help) input.setAttribute("aria-describedby", helpId);
  return h("div", { class: "field" }, h("label", { for: input.id }, label), input, help ? h("p", { class: "help", id: helpId }, help) : null);
}
export const input = (props: Props = {}) => h("input", { type: "text", ...props });
export const textarea = (props: Props = {}, value = "") => { const el = h("textarea", { rows: 4, ...props }); el.value = value; return el; };
export function select(options: [string, string][], value: string, onchange?: (v: string) => void) { const el = h("select", { onchange: () => onchange?.(el.value) }, options.map(([v, text]) => h("option", { value: v }, text))); el.value = value; return el; }
export function choices<T extends string | number>(label: string, options: [T, string][], value: T, onchange: (v: T) => void) {
  const box = h("div", { class: "chips", role: "group", "aria-label": label }), draw = () => fill(box, options.map(([v, text]) => h("button", { type: "button", class: "chip", "aria-pressed": String(v === value), onclick: () => { value = v; draw(); [...box.children].forEach((c, i) => { if (options[i][0] === v) (c as HTMLElement).focus(); }); onchange(v); } }, text)));
  draw(); return box;
}
export function toggle(label: string, text: string, on: boolean, change: (on: boolean) => Promise<boolean> | boolean) {
  const el = h("input", { type: "checkbox", role: "switch", checked: on, onchange: async () => { el.disabled = true; el.checked = await change(el.checked); el.disabled = false; } });
  return h("label", { class: "row toggle" }, h("span", { class: "row-main" }, h("span", { class: "row-title" }, label), h("span", { class: "row-text" }, text)), el);
}
export function form(fields: Child[], submit: string, onsubmit: (button: HTMLButtonElement) => Promise<void>) {
  const problem = h("div", { class: "form-problem", "aria-live": "assertive" }), send = h("button", { type: "submit", class: "btn primary" }, h("span", {}, submit));
  const el = h("form", { class: "form", novalidate: true, onsubmit: async (e: SubmitEvent) => {
    e.preventDefault(); if (send.getAttribute("aria-busy") === "true") return;
    fill(problem); send.setAttribute("aria-busy", "true");
    try { await onsubmit(send); } catch (error) { fill(problem, note("bad", said(error))); } finally { send.removeAttribute("aria-busy"); }
  } }, ...fields, problem, send);
  return el;
}

/* ---------- words and numbers ---------- */
const lagos = { timeZone: "Africa/Lagos" } as const;
export const naira = (kobo: number) => "₦" + (kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: kobo % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const day = (value: string | number) => new Date(typeof value === "string" ? value + "T12:00:00+01:00" : value).toLocaleDateString("en-NG", { ...lagos, weekday: "short", day: "numeric", month: "short" });
export const time = (at: number) => new Date(at).toLocaleTimeString("en-GB", { ...lagos, hour: "numeric", minute: "2-digit", hour12: true });
export const when = (at: number) => day(at) + ", " + time(at);
export const many = (n: number, one: string, more = one + "s") => n.toLocaleString("en-NG") + " " + (n === 1 ? one : more);
export function ago(at: number, now = Date.now()) { const m = Math.round((now - at) / 60_000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? many(Math.round(m / 60), "hour") + " ago" : m < 10_080 ? many(Math.round(m / 1440), "day") + " ago" : day(at); }
export function until(at: number, now = Date.now()) { const m = Math.round((at - now) / 60_000); return m <= 0 ? "now" : m < 60 ? "in " + m + " min" : m < 1440 ? "in " + many(Math.round(m / 60), "hour") : "in " + many(Math.round(m / 1440), "day"); }
export const clock = (ms: number) => { const s = Math.ceil(ms / 1000), p = (n: number) => String(n).padStart(2, "0"), hours = Math.floor(s / 3600); return (hours ? hours + ":" : "") + p(Math.floor(s / 60) % 60) + ":" + p(s % 60); };
export const today = () => new Date().toLocaleDateString("en-CA", lagos);
export const score = (n: number | null | undefined) => n === null || n === undefined ? "–" : String(Math.round(n * 10) / 10);
