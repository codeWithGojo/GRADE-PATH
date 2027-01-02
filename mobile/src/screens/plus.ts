/* GradePath Plus: choose a plan, slide, and pay on Paystack's own page. The app never sees a card, and only the server, after asking Paystack, turns Plus on.
   Only the website's Android copy offers this. Google Play and Apple have their own rules for what is sold inside an app. */
import { again, api, checkStatus, me, setBilling } from "../app.ts";
import { paystackLink, sellsHere } from "../links.ts";
import * as phone from "../native.ts";
import { slide } from "../slide.ts";
import type { Billing, PlanOffer } from "../types.ts";
import { act, button, day, fill, h, icon, naira, note, said, sheet, tag, toast, type Child } from "../ui.ts";

export const sellsPlus = () => sellsHere(__FROM_WEBSITE__, phone.platform) && Boolean(me.account && me.status?.billingMode && me.status.billingPlans?.length);
const each = (p: PlanOffer) => p.interval === "weekly" ? "week" : "month";
const price = (p: PlanOffer) => `${naira(p.amount)} a ${each(p)}`;
let redraw: (() => void) | null = null, checking = false, word: { text: string; tone: "bad" | "info" } | null = null;
/* News about a payment goes in the sheet while it is open, where it can't cover the slide. */
const tell = (text: string, tone: "bad" | "info" = "info") => { if (redraw) word = { text, tone }; else toast(text, tone); };

/* What to say under Profile. */
export function plusLine(): string {
  const b = me.account?.billing;
  return b?.access === "grace" ? "Your renewal didn't go through" : b?.active ? "On" + (b.paidUntil ? " until " + day(b.paidUntil) : "") : b?.pending ? "A payment is waiting" : "Unlimited practice sets";
}

/* Asks the server, which asks Paystack. quiet: nobody pressed a button, so only real news is said. */
export async function checkPayment(quiet = false) {
  const reference = me.account?.billing?.pending, who = me.account?.id;
  if (!reference || !sellsPlus() || checking) return;
  checking = true; word = null;
  try {
    const b = await api<Billing>("/billing/verify", { method: "POST", body: { reference } });
    if (me.account?.id !== who) return;
    setBilling(b);
    if (b.active) toast("Payment confirmed. Plus is on.", "good");
    else if (!b.pending) tell("That payment didn't go through. You can try again.", "bad");
    else if (!quiet) tell("Paystack hasn't confirmed a payment yet. If you've just paid, wait a minute and check again.");
  } catch (error) { if (!quiet) tell(said(error), "bad"); }
  finally { checking = false; redraw?.(); }
}
async function pay(plan: PlanOffer) {
  word = null;
  try {
    const { url } = await api<{ url: string }>("/billing/start", { method: "POST", body: { plan: plan.key } }), link = paystackLink(url, true);
    if (!link) throw new Error("Paystack's page couldn't be opened safely. Nothing was paid.");
    await phone.openWeb(link);
  } catch (error) { tell(said(error), "bad"); }
  await checkStatus().catch(() => {}); // the server remembers the payment, even if its reply was lost
  redraw?.();
}
async function manage() {
  const link = paystackLink((await api<{ url: string }>("/billing/manage", { method: "POST", body: {} })).url);
  if (!link) throw new Error("Paystack's page couldn't be opened safely.");
  await phone.openWeb(link);
}

export function openPlus(why = "") {
  const plans = me.status?.billingPlans || [], box = h("div", { class: "stack" }), news = h("div", { role: "status" });
  let chosen = plans.find(p => p.key === "monthly") || plans[0];
  const slider = (plan: PlanOffer, label: string) => slide({ label, name: "Pay " + price(plan), question: `Paystack's page opens to take the payment. It renews every ${each(plan)} until you cancel.`, yes: "Go to Paystack" }, () => pay(plan));
  const check = button("Check my payment", e => void act(e, () => checkPayment()), "primary"), manager = () => button("Manage or cancel", e => void act(e, manage));
  function offer(): Child[] {
    const pick = h("div", { class: "plans", role: "group", "aria-label": "How to pay" }, plans.map(p => h("button", { type: "button", class: "plan", "aria-pressed": String(p === chosen), onclick: () => { chosen = p; word = null; draw(); box.querySelector<HTMLElement>(".plan[aria-pressed=true]")?.focus({ preventScroll: true }); } }, h("span", {}, p.interval === "weekly" ? "Weekly" : "Monthly"), h("strong", {}, naira(p.amount)))));
    return [h("ul", { class: "ticks" }, ["Unlimited practice sets. Free accounts get 3 a day", "Works in the app and on the website"].map(t => h("li", {}, icon("success", 20), h("span", {}, t)))), pick,
      slider(chosen, "Slide to pay " + naira(chosen.amount)), h("p", { class: "help" }, `Renews every ${each(chosen)} until you cancel. You pay on Paystack's page, so GradePath never sees your card.`)];
  }
  function draw() {
    const b = me.account?.billing, waiting = plans.find(p => p.key === b?.plan), held = box.contains(document.activeElement);
    fill(box, me.status?.billingMode === "test" ? h("div", { class: "tags" }, tag("Test mode: no real money", "warn")) : null,
      b?.access === "grace" ? [note("warn", h("p", {}, `Your renewal didn't go through. Plus stays on until ${day(b.graceUntil!)} while Paystack tries again.`)), manager()]
        : b?.active ? [note("good", h("p", {}, b.paidUntil ? `Plus is on until ${day(b.paidUntil)}.` : "Plus is on.")), b.canManage ? manager() : null]
        : b?.hasSubscription ? [note("warn", h("p", {}, "You have a subscription that isn't paid up. Check its renewal with Paystack.")), manager()]
        : b?.pending ? [note("info", h("p", {}, "Finish paying on Paystack's page, then come back here. Plus turns on once Paystack confirms it.")), check, b.canContinue && waiting ? slider(waiting, "Slide to open Paystack again") : null]
        : [why && !word ? note("info", h("p", {}, why)) : null, offer()]);
    fill(news, word ? note(word.tone, h("p", {}, word.text)) : null);
    if (held) box.closest<HTMLElement>(".sheet")?.focus({ preventScroll: true }); // the button that had it was drawn again
  }
  if (!chosen) return;
  word = null; draw(); redraw = draw;
  sheet("GradePath Plus", () => [box, news], () => { redraw = null; again(); });
}
