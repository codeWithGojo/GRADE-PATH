/* The seats on the front door: an exam hall seen from above, with an aisle, where some lights are already on. A picture only. */
(function () {
  "use strict";
  const ON = new Set([2, 9, 15, 17, 22, 28, 32, 37, 45, 50, 53, 58]), AISLE = 6;
  for (const hall of document.querySelectorAll("[data-hall]")) {
    hall.className = "seats"; hall.setAttribute("aria-hidden", "true");
    hall.replaceChildren(...Array.from({ length: 60 }, (_, i) => {
      const seat = document.createElement("i");
      if (i % 12 === AISLE) seat.className = "gone"; else if (ON.has(i)) seat.append(document.createElement("b"));
      return seat;
    }));
  }
  /* The lights come on one by one, once. */
  addEventListener("DOMContentLoaded", () => window.GradePathMotion?.pop([...document.querySelectorAll(".seats b")].filter(seat => seat.getClientRects().length), .07));
})();
