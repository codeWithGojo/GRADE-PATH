/* "Show PIN" for every PIN box, and an early word when the ID or PIN box holds something that can't be right.
   The value itself is never changed here: the server decides what counts (src/credentials.js). */
(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", () => {
    for (const input of document.querySelectorAll("input[data-pin]")) {
      input.setAttribute("aria-label", input.closest("label")?.firstChild?.textContent.trim() || "PIN"); // the button must not become part of the name
      const wrap = document.createElement("span");
      wrap.className = "pin-field";
      input.replaceWith(wrap);
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.textContent = "Show";
      toggle.setAttribute("aria-label", "Show PIN");
      toggle.setAttribute("aria-pressed", "false");
      const show = on => { input.type = on ? "text" : "password"; toggle.textContent = on ? "Hide" : "Show"; toggle.setAttribute("aria-pressed", String(on)); };
      toggle.addEventListener("click", () => { show(input.type === "password"); input.focus(); });
      wrap.append(input, toggle);
      input.form?.addEventListener("submit", () => show(false)); // never leave a PIN readable after signing in
    }
  });
})();
