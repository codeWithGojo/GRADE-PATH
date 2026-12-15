/* "For schools" booking: turns the mock-day form into a pre-filled email to GradePath.
   Nothing is stored or sent by GradePath itself; the school's own mail app sends it.
   The address lives in one place: SCHOOL_CONTACT below. Empty = booking closed (button disabled). */
(function (root) {
  "use strict";

  const SCHOOL_CONTACT = ""; // e.g. "schools@your-domain.example": set by the owner before launch.

  const clean = (value, max) => typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim().slice(0, max) : "";
  const validEmail = value => /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(value);

  /* Returns { ok, problems, href }. href is a mailto: link with subject and body filled in. */
  function bookingLink(form = {}, contact = SCHOOL_CONTACT) {
    const school = clean(form.school, 120), name = clean(form.name, 80), phone = clean(form.phone, 30);
    const city = clean(form.city, 60), date = clean(form.date, 10);
    const students = Number(form.students);
    const problems = [];
    if (!validEmail(contact)) problems.push("Booking isn't open yet.");
    if (!school) problems.push("Enter the school's name.");
    if (!name) problems.push("Enter a contact name.");
    if (!/^\+?[0-9 ()-]{7,20}$/.test(phone)) problems.push("Enter a phone number we can call.");
    if (!Number.isInteger(students) || students < 1 || students > 2000) problems.push("Enter the number of SS3 students (1–2000).");
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) problems.push("Choose a valid preferred date.");
    if (problems.length) return { ok: false, problems, href: "" };
    const body = [
      "Hello GradePath,", "",
      "We would like to book a free SS3 mock day.", "",
      "School: " + school, "City/town: " + (city || "not given"), "Contact: " + name, "Phone: " + phone,
      "SS3 students: " + students, "Preferred date: " + (date || "flexible"), "",
      "Sent from the GradePath For schools page."
    ].join("\n");
    const href = "mailto:" + contact + "?subject=" + encodeURIComponent("Free mock day request: " + school) + "&body=" + encodeURIComponent(body);
    return { ok: true, problems: [], href };
  }

  const schools = { SCHOOL_CONTACT, bookingOpen: validEmail(SCHOOL_CONTACT), bookingLink };
  if (typeof module !== "undefined" && module.exports) module.exports = schools;
  else root.GradePathSchools = schools;
})(globalThis);
