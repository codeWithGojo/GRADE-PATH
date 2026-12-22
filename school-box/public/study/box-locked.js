/* Sends the student back to the exam page, which is on another port of the same computer. */
document.getElementById("exam-link").href = location.protocol + "//" + location.hostname + ":" + document.body.dataset.exam + "/";
