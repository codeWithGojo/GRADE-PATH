/* For schools page: mock-day booking opens a pre-filled email in the school's own mail app. */
(function () {
  "use strict";
  const { byId, status } = GP;
  /* Download page. The Student app is open to anyone; School Box's address is only sent back for the right code. */
  const safe = url => /^https:\/\/github\.com\/codeWithGojo\/GRADE-PATH\/releases\/download\//.test(url);
  const student = byId("dl-student"), android = byId("dl-android"), androidNote = byId("dl-android-note"), box = byId("dl-box");
  let asked = false, studentUrl = "";
  async function findApps() {
    asked = true;
    status("dl-student-status", "");
    try {
      const response = await fetch("/api/download/apps"), data = await response.json();
      if (!response.ok || !safe(data.student?.url)) throw new Error();
      studentUrl = data.student.url;
      byId("dl-version").textContent = "Version " + data.version + " · 64-bit Windows 10 or 11";
      const ready = safe(data.android?.url);
      if (ready) android.href = data.android.url; else android.removeAttribute("href");
      byId("dl-android-get").hidden = byId("dl-android-steps").hidden = !ready;
      androidNote.textContent = ready ? "Version " + data.android.version + " · " + Math.max(1, Math.round(data.android.size / 1e6)) + " MB · Android 8 or newer. Free." : "The Android app isn't out yet. Until then, open your workspace in your phone's browser.";
    } catch { asked = false; if (!android.href) androidNote.textContent = "Couldn't check for the Android app just now. Check your internet, then open this page again."; status("dl-student-status", "Couldn't reach the download just now. Check your internet, then press the button to try again.", "error"); }
  }
  student.addEventListener("click", async () => { if (!studentUrl) await findApps(); if (studentUrl) location.assign(studentUrl); });
  GP.onPage?.(page => { if (page === "download" && !asked && location.protocol !== "file:") findApps(); });
  byId("dl-code").addEventListener("input", () => { box.hidden = true; status("dl-code-status", ""); });
  byId("dl-code-form").addEventListener("submit", async event => {
    event.preventDefault();
    const field = byId("dl-code"), send = byId("dl-code-send"), code = field.value.trim();
    box.hidden = true;
    if (!code) { status("dl-code-status", "Type the code GradePath gave you.", "error"); field.focus(); return; }
    send.disabled = true; status("dl-code-status", "Checking…");
    try {
      const response = await fetch("/api/download/school-box", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !safe(data.url)) throw new Error(data.error || "That didn't work. Try again in a moment.");
      byId("dl-link").href = data.url; box.hidden = false;
      status("dl-code-status", "Code accepted. Version " + data.version + (data.size ? ", " + Math.round(data.size / 1e6) + " MB." : "."), "success");
      byId("dl-link").focus();
    } catch (error) { status("dl-code-status", error instanceof TypeError ? "Couldn't reach GradePath. Check your internet and try again." : error.message, "error"); field.focus(); }
    finally { send.disabled = false; }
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
