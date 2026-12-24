/* The window itself decides where a link may go (online-window.js), so a changed address here leads nowhere else. */
const asked = new URLSearchParams(location.search);
document.getElementById("again").href = asked.get("to") || "#";
document.getElementById("exams").hidden = !(asked.get("name") || "").startsWith("School Box");
if (matchMedia("(prefers-color-scheme: dark)").matches) document.documentElement.dataset.theme = "dark";
addEventListener("online", () => document.getElementById("again").click());
