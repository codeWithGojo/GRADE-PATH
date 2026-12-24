/* For schools page: mock-day booking opens a pre-filled email in the school's own mail app. */
(function () {
  "use strict";
  const { byId, status } = GP;
  /* Download page: link straight to the newest installer. If this fails, the releases page link still works. */
  let asked = false;
  GP.onPage?.(page => {
    if (page !== "download" || asked || location.protocol === "file:") return;
    asked = true;
    fetch("/api/download/school-box").then(response => response.ok ? response.json() : Promise.reject()).then(({ version, size, url }) => {
      if (!/^https:\/\/github\.com\/codeWithGojo\/GRADE-PATH\/releases\/download\//.test(url)) return;
      byId("dl-link").href = url;
      byId("dl-student").href = url.slice(0, url.lastIndexOf("/") + 1) + "GradePath-Student-Setup-" + version + ".exe"; // same release
      /* Features are listed only once the published version has them. */
      const number = text => text.split(".").reduce((total, part) => total * 1000 + Number(part), 0);
      for (const item of document.querySelectorAll("#download [data-from]")) item.hidden = number(version) < number(item.dataset.from);
      byId("dl-version").textContent = "Version " + version + (size ? " · " + Math.round(size / 1e6) + " MB" : "") + " · 64-bit Windows 10 or 11";
    }).catch(() => { asked = false; });
  });
  const S = window.GradePathSchools;
  const submit = byId("md-submit");
  if (!S.bookingOpen) {
    /* Nothing offers a booking until there is somewhere to send it. */
    submit.disabled = true;
    const right = document.querySelector("#mockday-form").closest(".stack");
    for (const part of document.querySelectorAll("#schools [data-booking]")) part.hidden = true;
    right.append(byId("schools-does").closest(".card"));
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
