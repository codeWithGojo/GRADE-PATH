/* Choices about this phone. They belong to the phone, not to an account. */
import { store } from "./app.ts";
export type Look = "auto" | "light" | "dark";
export const look = () => (store.getItem("look") || "auto") as Look;
export function applyLook() {
  const dark = look() === "dark" || (look() === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light"; document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#09111d" : "#0f1b2d");
}
export const setLook = (v: Look) => { store.setItem("look", v); applyLook(); };
export const lockOn = () => store.getItem("lock") === "1";
export const remindersOn = () => store.getItem("reminders") === "1";
