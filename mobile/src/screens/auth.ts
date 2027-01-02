/* Before the app proper: the first screens, signing in, a new password, the lock, and "this version is too old". */
import { api, back, go, me, openAlone, page, practice, signIn, signOut, start, store, unsentCount, type View } from "../app.ts";
import * as phone from "../native.ts";
import { act, add, ask, button, field, form, h, icon, input, note, type IconName } from "../ui.ts";
import { logo, makers } from "../logo.ts";
import { updates } from "./updates.ts";

const bare = (title: string, el: HTMLElement): View => ({ title, el, bare: true });
export function welcome(): View {
  const point = (name: IconName, text: string) => h("li", {}, icon(name, 24), h("span", {}, text));
  return bare("Welcome", h("div", { class: "welcome" }, logo(), h("h1", { tabIndex: -1 }, "School and study, in your pocket."),
    h("ul", {}, point("target", "Practise by subject and topic, with every answer explained"), point("school", "See your results, timetable and assignments when your school uses GradePath"), point("offline", "Keep studying when there's no internet")),
    h("div", { class: "grow" }), h("div", { class: "stack" }, button("Sign in", () => go(login()), "primary"), button("Create an account", () => go(register())), button("Study without an account", () => { store.setItem("guest", "1"); start(); }, "quiet")), makers()));
}

const email = (value = "") => input({ type: "email", name: "email", autocomplete: "username", inputmode: "email", autocapitalize: "none", spellcheck: "false", required: true, value });
function password(autocomplete: string) {
  const el = input({ type: "password", name: "password", autocomplete, required: true }), show = h("button", { type: "button", class: "btn quiet", "aria-pressed": "false", onclick: () => { const on = el.type === "password"; el.type = on ? "text" : "password"; show.textContent = on ? "Hide password" : "Show password"; show.setAttribute("aria-pressed", String(on)); } }, "Show password");
  return { el, show };
}
const need = (el: HTMLInputElement, text: string) => { if (!el.value.trim()) { el.focus(); throw new Error(text); } };
async function into() { start(); await offerGuestSets(); }
async function offerGuestSets() {
  const n = practice.guestSets;
  if (n && await ask("Add this phone's practice?", `${n === 1 ? "One practice set was" : n + " practice sets were"} done here before you signed in. If ${n === 1 ? "it is" : "they are"} yours, add ${n === 1 ? "it" : "them"} to your account.`, "Add to my account", { no: "Not mine" })) practice.takeGuest();
}

export function login(said = ""): View {
  const mail = email(me.expired), pass = password("current-password");
  return { ...page("Sign in", said || me.expired ? note("info", said || "You were signed out. Sign in again to carry on. Anything not yet sent is still on this phone.") : null,
    form([field("Email", mail), field("Password", pass.el), pass.show], "Sign in", async () => { need(mail, "Enter your email."); need(pass.el, "Enter your password."); await signIn("/login", { email: mail.value.trim(), password: pass.el.value }); pass.el.value = ""; await into(); }),
    button("Forgot your password?", () => go(forgot(mail.value)), "quiet"), h("p", { class: "help" }, "Use the same email and password as the GradePath website.")) };
}
export function register(): View {
  const mail = email(), pass = password("new-password"), invite = input({ autocomplete: "off" });
  return page("Create an account", form([field("Email", mail), field("Password", pass.el, "At least 10 characters."), pass.show, me.status?.inviteRequired ? field("Invite code", invite) : null], "Create account", async () => {
    need(mail, "Enter your email."); need(pass.el, "Choose a password.");
    await signIn("/register", { email: mail.value.trim(), password: pass.el.value, ...(invite.value ? { invite: invite.value } : {}) }); pass.el.value = ""; await into();
  }));
}
export function forgot(was = ""): View {
  const mail = email(was), el = h("div", { class: "stack" });
  add(el, [h("p", {}, "We'll email you a link to choose a new password."), form([field("Email", mail)], "Send the link", async () => { need(mail, "Enter your email."); await api("/password/forgot", { method: "POST", body: { email: mail.value.trim() } }); el.replaceChildren(note("good", h("p", {}, "If that email has a GradePath account, a link is on its way. It works for 30 minutes."))); })]);
  return { title: "Forgot password", el };
}
export function reset(token: string): View {
  const pass = password("new-password");
  return page("Choose a new password", form([field("New password", pass.el, "At least 10 characters."), pass.show], "Save password", async () => { need(pass.el, "Choose a password."); await api("/password/reset", { method: "POST", body: { password: pass.el.value, token } }); pass.el.value = ""; openAlone(login("Your password is changed. Sign in with the new one.")); }));
}
/* A link only brings the person here. Nothing changes until they press the button. */
export function confirmEmail(kind: "verify" | "email", token: string): View {
  const change = kind === "email", el = h("div", { class: "stack" });
  add(el, [h("p", {}, change ? "Confirm that you want to use your new email address. You'll sign in again afterwards." : "Confirm that this email address is yours."),
    button("Confirm", e => void act(e, async () => { await api(change ? "/account/email/confirm" : "/account/verify", { method: "POST", body: { token } }); el.replaceChildren(note("good", h("p", {}, "Your email is confirmed.")), button("Continue", () => start(), "primary")); }), "primary"), button("Not now", () => { void back().then(done => { if (!done) start(); }); })]);
  return { title: "Confirm email", el };
}

export function locked(opened: () => void): View {
  const go = () => void phone.unlock().then(ok => { if (ok) opened(); });
  const el = h("div", { class: "welcome" }, logo(), h("div", { class: "grow" }), h("h1", { tabIndex: -1 }, "GradePath is locked."), h("p", {}, "Use your fingerprint, face or screen lock to open it."), h("div", { class: "grow" }), h("div", { class: "stack" }, button("Unlock", go, "primary", "lock"), button("Sign out instead", () => void leave(), "quiet")));
  setTimeout(go, 300);
  return bare("Locked", el);
}
export async function leave() {
  const n = unsentCount();
  if (await ask("Sign out?", n ? "Some of your work hasn't been sent yet. It stays on this phone and is sent when you sign in again here with the same account." : "Saved copies of your school records are removed from this phone.", "Sign out", { danger: n > 0, no: "Stay signed in" })) await signOut();
}
export function tooOld(): View {
  return bare("Update", h("div", { class: "welcome" }, logo(), h("div", { class: "grow" }), h("h1", { tabIndex: -1 }, "Please update GradePath."), h("p", {}, "This version no longer works with GradePath's service. Your work on this phone is kept."), h("div", { class: "grow" }), button("Update the app", () => go(updates()), "primary")));
}
