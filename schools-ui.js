/* For schools page: mock-day booking opens a pre-filled email in the school's own mail app. */
(function () {
  "use strict";
  const { byId, status } = GP;
  const S = window.GradePathSchools;
  const submit = byId("md-submit");
  if (!S.bookingOpen) {
    submit.disabled = true;
    submit.textContent = "Booking opens soon";
    status("md-status", "Mock-day booking isn't open yet. Check back soon.");
  }
  byId("mockday-form").addEventListener("submit", event => {
    event.preventDefault();
    const result = S.bookingLink({
      school: byId("md-school").value, city: byId("md-city").value, name: byId("md-name").value,
      phone: byId("md-phone").value, students: byId("md-students").value, date: byId("md-date").value
    });
    if (!result.ok) { status("md-status", result.problems.join(" "), "error"); return; }
    status("md-status", "Your mail app should open with the request filled in. Press send there to finish.", "success");
    location.href = result.href;
  });
})();
