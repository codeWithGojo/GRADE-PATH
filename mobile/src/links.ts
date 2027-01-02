/* Links that open the app. A link can only choose a screen or carry a one-use code for the person to confirm. It never does anything by itself. */
export type Target = { screen: "home" | "learn" | "practice" | "exams" | "notices" | "assignments" | "profile" } | { screen: "reset" | "verify" | "email"; token: string };
const SCREENS = ["home", "learn", "practice", "exams", "notices", "assignments", "profile"] as const;
const TOKEN = /^[\w-]{43}$/;

export function readLink(link: string, site: string): Target | null {
  if (typeof link !== "string" || link.length > 500 || !URL.canParse(link)) return null;
  const url = new URL(link);
  if (url.username || url.password) return null;
  const ours = url.protocol === "gradepath:" ? url.host === "open" : URL.canParse(site) && url.origin === new URL(site).origin && url.protocol === "https:";
  if (!ours) return null;
  const coded = /^#(reset|verify|email)=(.+)$/.exec(url.hash);
  if (coded) return TOKEN.test(coded[2]) ? { screen: coded[1] as "reset", token: coded[2] } : null;
  if (url.protocol !== "gradepath:") return { screen: "home" };
  const screen = SCREENS.find(s => s === url.pathname.replace(/^\/+|\/+$/g, ""));
  return screen ? { screen } : null;
}

/* 1.10.0 is newer than 1.9.2. Anything that isn't three numbers counts as no answer. */
export function older(mine: string, other = "") {
  const read = (v: string) => /^\d+\.\d+\.\d+$/.test(v) ? v.split(".").map(Number) : null, a = read(mine), b = read(other);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}
/* Payment pages and downloads open only where they should, whatever a reply says. "" means don't open it. */
export function paystackLink(value: unknown, checkout = false) { const link = typeof value === "string" ? webLink(value) : "", host = link && new URL(link).hostname; return host === "checkout.paystack.com" || (!checkout && (host === "paystack.com" || host.endsWith(".paystack.com"))) ? link : ""; }
export const apkLink = (value: unknown) => typeof value === "string" && /^https:\/\/github\.com\/codeWithGojo\/GRADE-PATH\/releases\/download\/gradepath-android\/GradePath-\d+\.\d+\.\d+\.apk$/.test(value) ? value : "";
/* Plus is sold only in the APK from the website, never in a store's copy. */
export const sellsHere = (fromWebsite: boolean, platform: string) => fromWebsite && platform !== "ios";
/* A web address from a school's data, or "" when it isn't one that is safe to open. */
export function webLink(value: string) { if (!URL.canParse(value)) return ""; const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? url.href : ""; }
