// Builds school-box/public/media/exam-keys.mp4: still pictures of School Box + key caps + a Windows voice. No screen recording.
// Needs Windows. Run from school-box: node scripts/tutorial/make.mjs [work folder]
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "../../src/server.js";
import { questionPack } from "../../src/shared.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const here = fileURLToPath(new URL("./", import.meta.url)), media = fileURLToPath(new URL("../../public/media/", import.meta.url));
const work = process.argv[2] || mkdtempSync(join(tmpdir(), "exam-keys-"));
mkdirSync(work, { recursive: true }); mkdirSync(media, { recursive: true });
const scenes = JSON.parse(readFileSync(join(here, "scenes.json"), "utf8"));
const W = 1280, H = 720, BAR = 124;

/* 1. Real screens, from a real (in-memory) School Box. The answers given are the right ones. */
async function capture() {
  const box = createServer({ withQuestionPack: true });
  const keyed = new Map(questionPack().questions.map(q => [q.id, q]));
  const pick = (subject, n) => [...keyed.values()].filter(q => q.subject === subject && q.type === "objective" && !q.passageId && q.stem.length < 110 && q.options.every(o => o.length < 45)).slice(0, n).map(q => q.id);
  const subjects = ["Government", "Economics", "Biology"].map(name => ({ name, questionIds: pick(name, 20) }));
  box.service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada Obi", className: "SS3" });
  box.service.createExam({ title: "Practice test", template: "term", minutes: 120, subjects, status: "open" });
  const http = await box.listen(0, "127.0.0.1"), browser = await chromium.launch();
  const shots = {};
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H - BAR } });
    const snap = async name => { await page.waitForFunction(() => document.getElementById("save-status").textContent === "All answers saved."); shots[name] = (await page.screenshot()).toString("base64"); };
    await page.goto("http://127.0.0.1:" + http.address().port + "/");
    await page.fill("#login-id", "SS3-001"); await page.fill("#login-pin", "4821"); await page.click("#login-form [type=submit]");
    await page.click("#exam-list button"); await page.waitForSelector(".option");
    const correct = async () => {
      const stem = await page.textContent(".stem");
      const q = [...keyed.values()].find(x => x.stem.replace(/<[^>]+>/g, "") === stem);
      return "ABCD"[q ? q.answer : 0];
    };
    const letters = {};
    for (let n = 1; n <= 5; n++) {
      await snap("q" + n);
      letters[n] = await correct();
      await page.keyboard.press(letters[n].toLowerCase());
      await snap("q" + n + "-answered");
      if (n < 5) await page.keyboard.press("n");
    }
    for (let n = 6; n <= 12; n++) { await page.keyboard.press("n"); if (n !== 8 && n !== 11) await page.keyboard.press((await correct()).toLowerCase()); }
    await page.locator("#grid").evaluate(el => scrollTo(0, el.getBoundingClientRect().bottom + scrollY - innerHeight + 90));
    await snap("grid");
    await page.evaluate(() => scrollTo(0, 0));
    await page.keyboard.press("s"); await page.waitForSelector("#submit-dialog[open]"); await page.waitForTimeout(300);
    shots.submit = (await page.screenshot()).toString("base64");
    return { shots, letters };
  } finally { await browser.close(); await box.close(); }
}

/* 2. Voice. */
function voice() {
  execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(here, "voice.ps1"), "-Out", work], { stdio: "inherit" });

}

/* 3. Draws one still picture for each moment of the lesson. Nothing is recorded. */
const GAP = .7, LEAD = .15;
function timeline() {
  let at = 0;
  return scenes.map(s => {
    const wav = readFileSync(join(work, s.id + ".wav")), length = (wav.length - 46) / 44100 + GAP, start = at;
    at += length;
    return { ...s, start, length };
  });
}
function moment(s, done, letters) {
  let shot = s.shot, down = "", lines = 0;
  if (s.shot === "card") lines = s.lines.filter((_, i) => done >= .12 + i * .2).length;
  else if (s.then) { if (done > .55) shot = s.then; if (done > .5 && done < .7) down = s.press === "answer" ? letters[s.shot.slice(1)] : s.press; }
  else if (s.press && done < .18) down = s.press;
  if (s.flip) {
    const from = .2, step = (1 - from - .12) / (s.flip.length - 1), k = done < from ? 0 : Math.min(s.flip.length - 1, Math.floor((done - from) / step) + 1);
    shot = s.flip[k];
    if (done >= from && (done - from) % step < step * .45 && done < .9) down = k % 2 ? "LETTER" : "N";
  }
  return { shot, down, lines };
}
async function draw({ shots, letters }, plan) {
  const frames = [];
  for (const s of plan) {
    let last = "";
    const count = Math.round(s.length * 10);
    for (let i = 0; i < count; i++) {
      const m = moment(s, i / count, letters), key = JSON.stringify(m);
      if (key !== last) frames.push({ ...m, scene: s, seconds: 0 });
      last = key;
      frames.at(-1).seconds += s.length / count;
    }
  }
  const browser = await chromium.launch(), total = plan.at(-1).start + plan.at(-1).length;
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    await page.setContent("<canvas></canvas>");
    await page.evaluate(async ({ shots, W, H }) => {
      const canvas = document.querySelector("canvas"); canvas.width = W; canvas.height = H;
      globalThis.images = {};
      for (const [name, data] of Object.entries(shots)) { const i = new Image(); i.src = "data:image/png;base64," + data; await i.decode(); images[name] = i; }
    }, { shots, W, H });
    let shown = 0;
    for (const [n, f] of frames.entries()) {
      shown += f.seconds;
      const png = await page.evaluate(({ f, W, H, BAR, part }) => {
        const canvas = document.querySelector("canvas"), c = canvas.getContext("2d"), s = f.scene, font = (size, weight = 600) => weight + " " + size + "px 'Segoe UI', sans-serif";
        c.textBaseline = "middle"; c.textAlign = "left"; c.fillStyle = "#f5f5f6"; c.fillRect(0, 0, W, H);
        if (f.shot === "card") {
          c.fillStyle = "#ffffff"; c.fillRect(0, 0, W, H);
          c.drawImage(images.q1, 12, 11, 134, 34, 106, 82, 201, 51); // the logo, from the page's own header
          c.fillStyle = "#1b1b1f";
          c.font = font(62, 700); c.fillText(s.title, 108, 212);
          s.lines.slice(0, f.lines).forEach((line, i) => {
            c.fillStyle = "#1f1f24"; c.beginPath(); c.arc(134, 316 + i * 82, 24, 0, 7); c.fill();
            c.fillStyle = "#fff"; c.font = font(24, 700); c.textAlign = "center"; c.fillText(i + 1, 134, 317 + i * 82);
            c.fillStyle = "#1b1b1f"; c.font = font(34, 500); c.textAlign = "left"; c.fillText(line, 180, 317 + i * 82);
          });
        } else c.drawImage(images[f.shot], 0, 0);
        c.fillStyle = "#1f1f24"; c.fillRect(0, H - BAR, W, BAR);
        let x = 40;
        for (const label of s.keys || []) {
          const down = label === f.down, y = H - BAR + 28;
          c.font = font(label.length > 1 ? 20 : 32, 700);
          const w = Math.max(60, c.measureText(label).width + 32);
          c.fillStyle = down ? "#8d0b20" : "#0f0f13"; c.beginPath(); c.roundRect(x, y + 6, w, 60, 10); c.fill();
          c.fillStyle = down ? "#c8102e" : "#ffffff"; c.beginPath(); c.roundRect(x, y + (down ? 5 : 0), w, 60, 10); c.fill();
          c.fillStyle = down ? "#ffffff" : "#1b1b1f"; c.textAlign = "center"; c.fillText(label, x + w / 2, y + 31 + (down ? 5 : 0));
          x += w + 14;
        }
        c.textAlign = "left"; c.fillStyle = "#fff"; c.font = font(32); c.fillText(s.caption, x + (s.keys ? 18 : 0), H - BAR / 2);
        c.fillStyle = "#c8102e"; c.fillRect(0, H - 5, W * part, 5);
        return canvas.toDataURL("image/png").split(",")[1];
      }, { f, W, H, BAR, part: shown / total });
      f.file = "frame-" + String(n).padStart(3, "0") + ".png";
      writeFileSync(join(work, f.file), Buffer.from(png, "base64"));
      if (f.scene === plan[0]) writeFileSync(join(media, "exam-keys.png"), Buffer.from(png, "base64"));
    }
  } finally { await browser.close(); }
  return frames.map(f => ({ file: f.file, seconds: f.seconds }));
}

/* 4. Joins pictures and voice into an MP4 with Windows' own video maker, and writes the captions. */
function join4(frames, plan) {
  writeFileSync(join(work, "video.json"), JSON.stringify({ frames, voices: plan.map(s => ({ file: s.id + ".wav", start: s.start + LEAD })) }));
  execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(here, "video.ps1"), "-Work", work, "-Out", join(media, "exam-keys.mp4")], { stdio: "inherit" });
  const stamp = s => new Date(s * 1000).toISOString().slice(11, 23);
  const cues = plan.flatMap(s => {
    const parts = s.say.replace(/\[([A-Z])\]/g, "$1").match(/[^.]+\./g).map(x => x.trim()), chars = parts.join("").length;
    let t = s.start + LEAD;
    return parts.map(text => { const from = t; t += (s.length - GAP) * text.length / chars; return stamp(from) + " --> " + stamp(t) + "\n" + text; });
  });
  writeFileSync(join(media, "exam-keys.vtt"), "WEBVTT\n\n" + cues.join("\n\n") + "\n");
}

const [, screens] = [voice(), await capture()], plan = timeline(), frames = await draw(screens, plan);
join4(frames, plan);
console.log(frames.length + " pictures, " + Math.round(plan.at(-1).start + plan.at(-1).length) + " seconds");
process.exit();
