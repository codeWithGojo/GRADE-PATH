/* Slide to do something that costs money. The thumb must travel the whole way, so it can't happen by a stray touch.
   A tap, a keyboard or a screen reader can't slide, so pressing the thumb asks in words instead. */
import { ask, h, icon } from "./ui.ts";

const FULL = .92; // how far along counts as all the way

export function slide({ label, name, question, yes }: { label: string; name: string; question: string; yes: string }, run: () => Promise<unknown>) {
  let from = 0, x = 0, holding = false, dragged = false, busy = false;
  const thumb = h("button", { type: "button", class: "slide-thumb", "aria-label": name }, icon("next", 24));
  const el = h("div", { class: "slide" }, h("span", { class: "slide-fill", "aria-hidden": "true" }), h("span", { class: "slide-label", "aria-hidden": "true" }, label), thumb);
  const room = () => Math.max(1, el.clientWidth - thumb.offsetWidth - 8);
  const move = (to: number) => { x = Math.min(room(), Math.max(0, to)); el.style.setProperty("--x", x + "px"); el.style.setProperty("--seen", String(Math.max(0, 1 - x / room() * 1.6))); };
  async function go() {
    if (busy) return;
    busy = true; move(room()); el.dataset.state = "busy"; thumb.setAttribute("aria-busy", "true");
    try { await run(); } finally { busy = false; delete el.dataset.state; thumb.removeAttribute("aria-busy"); move(0); }
  }
  const letGo = (finished: boolean) => {
    if (!holding) return;
    holding = false; delete el.dataset.state;
    if (finished && x >= room() * FULL) void go(); else move(0);
  };
  thumb.onpointerdown = e => { if (busy || holding || e.button) return; holding = true; dragged = false; from = e.clientX; thumb.setPointerCapture(e.pointerId); el.dataset.state = "held"; };
  thumb.onpointermove = e => { if (!holding) return; if (Math.abs(e.clientX - from) > 6) dragged = true; move(e.clientX - from); };
  thumb.onpointerup = () => letGo(true);
  thumb.onpointercancel = () => letGo(false);
  thumb.onclick = async e => { const slid = dragged && e.detail > 0; dragged = false; if (slid || busy) return; if (await ask(name + "?", question, yes)) void go(); };
  return el;
}
