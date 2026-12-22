// Builds school-box/public/media/exam-keys.mp4: still pictures of School Box + key caps + an offline voice. No screen recording.
// Needs ffmpeg, Python with piper-tts, the voice file named in voice.py, playwright (not in package.json) and the Inter font.
// Run from school-box: PYTHON=/path/to/python node scripts/tutorial/make.mjs voice.onnx [work folder]
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "../../src/server.js";
import { questionPack } from "../../src/shared.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const here = fileURLToPath(new URL("./", import.meta.url)), media = fileURLToPath(new URL("../../public/media/", import.meta.url));
if (!process.argv[2]) throw new Error("Give the voice file: node scripts/tutorial/make.mjs voice.onnx [work folder]");
const work = process.argv[3] || mkdtempSync(join(tmpdir(), "exam-keys-"));
mkdirSync(work, { recursive: true }); mkdirSync(media, { recursive: true });
const scenes = JSON.parse(readFileSync(join(here, "scenes.json"), "utf8"));
const W = 1280, H = 720, BAR = 124, FPS = 10; // ten pictures a second is plenty for stills
const FONT = "'Segoe UI', Inter, 'Liberation Sans', sans-serif";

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
    await page.evaluate(font => document.documentElement.style.setProperty("--font", font), FONT);
    const correct = async () => {
      const stem = await page.textContent(".stem");
      const q = [...keyed.values()].find(x => x.stem.replace(/<[^>]+>/g, "") === stem);
      return "ABCD"[q ? q.answer : 0];
    };
    const letters = {};
    for (let n = 1; n <= 5; n++) {
      await snap("q" + n);
      letters[n] = await correct();
      if (n === 5) { await page.keyboard.press(letters[n] === "B" ? "c" : "b"); await snap("q5-first"); } // a first choice, changed in the next picture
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

/* 2. Voice. Says each sentence on its own, so pictures and captions can follow the real speech. */
const sentences = s => s.say.match(/[^.]+\./g).map(x => x.trim());
function voice() {
  const jobs = join(work, "voice.json");
  writeFileSync(jobs, JSON.stringify(scenes.map(s => ({ id: s.id, sentences: sentences(s) }))));
  return JSON.parse(execFileSync(process.env.PYTHON || "python3", [join(here, "voice.py"), process.argv[2], jobs, work], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }));
}
const seconds = file => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }));

/* 3. Draws one still picture for each moment of the lesson. Nothing is recorded. */
const GAP = .7, LEAD = .15;
function timeline(spoken) {
  let at = 0;
  return scenes.map(s => {
    const voiced = seconds(join(work, s.id + ".wav")), length = Math.ceil((LEAD + voiced + GAP) * FPS) / FPS, start = at; // whole pictures only
    at += length;
    return { ...s, start, length, voiced, cues: spoken[s.id].map(t => t + LEAD) };
  });
}
/* What is on screen `t` seconds into a scene. lineAt and flipAt hold the number of the sentence that brings in each line or picture (4.5 = halfway through sentence 4). */
function moment(s, t, letters) {
  const done = t / s.length;
  let shot = s.shot, down = "", lines = 0;
  if (s.shot === "card") lines = s.lines.filter((_, i) => s.lineAt ? t >= s.cues[s.lineAt[i]] - LEAD : done >= .12 + i * .2).length;
  else if (s.then) { if (done > .55) shot = s.then; if (done > .5 && done < .7) down = s.press === "answer" ? letters[parseInt(s.shot.slice(1))] : s.press; }
  else if (s.press && done < .18) down = s.press;
  if (s.flip) {
    const when = n => { const i = Math.floor(n); return s.cues[i] + (n - i) * ((s.cues[i + 1] ?? LEAD + s.voiced) - s.cues[i]); };
    const k = s.flipAt.findLastIndex(n => t >= when(n));
    if (k >= 0) { shot = s.flip[k]; if (k > 0 && t - when(s.flipAt[k]) < .8) down = shot.endsWith("-answered") ? "LETTER" : "N"; }
  }
  return { shot, down, lines };
}
async function draw({ shots, letters }, plan) {
  const frames = [];
  for (const s of plan) {
    let last = "";
    const count = Math.round(s.length * FPS);
    for (let i = 0; i < count; i++) {
      const m = moment(s, i / FPS, letters), key = JSON.stringify(m);
      if (key !== last) frames.push({ ...m, scene: s, count: 0 });
      last = key;
      frames.at(-1).count += 1;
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
      shown += f.count / FPS;
      const png = await page.evaluate(({ f, W, H, BAR, FONT, part }) => {
        const canvas = document.querySelector("canvas"), c = canvas.getContext("2d"), s = f.scene, font = (size, weight = 600) => weight + " " + size + "px " + FONT;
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
      }, { f, W, H, BAR, FONT, part: shown / total });
      f.png = Buffer.from(png, "base64");
      writeFileSync(join(work, "frame-" + String(n).padStart(3, "0") + ".png"), f.png); // kept so the pictures can be checked
      if (f.scene === plan[0]) writeFileSync(join(media, "exam-keys.png"), f.png);
    }
  } finally { await browser.close(); }
  return frames;
}

/* 4. Joins pictures and voice into an MP4 with ffmpeg. Each still is sent as many times as it is shown, so nothing drifts. */
async function film(frames, plan) {
  const parts = plan.map((s, i) => `[${i + 1}]aresample=44100,adelay=${LEAD * 1000}:all=1,apad=whole_dur=${s.length},atrim=0:${s.length}[a${i}]`);
  const sound = parts.join(";") + ";" + plan.map((_, i) => `[a${i}]`).join("") + `concat=n=${plan.length}:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=44100[a]`;
  const ffmpeg = spawn("ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "png", "-i", "-",
    ...plan.flatMap(s => ["-i", join(work, s.id + ".wav")]), "-filter_complex", sound, "-map", "0:v", "-map", "[a]",
    "-c:v", "libx264", "-preset", "slow", "-tune", "stillimage", "-crf", "20", "-pix_fmt", "yuv420p", "-g", String(FPS * 5),
    "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-c:a", "aac", "-b:a", "96k", "-ac", "1", "-movflags", "+faststart", join(media, "exam-keys.mp4")], { stdio: ["pipe", "inherit", "inherit"] });
  const closed = once(ffmpeg, "close");
  for (const f of frames) for (let i = 0; i < f.count; i++) if (!ffmpeg.stdin.write(f.png)) await once(ffmpeg.stdin, "drain");
  ffmpeg.stdin.end();
  const [code] = await closed;
  if (code !== 0) throw new Error("ffmpeg could not make the video.");
}

/* 5. Captions, timed to the spoken sentences. Very short ones share a caption so they can be read. */
function captions(plan) {
  const stamp = s => new Date(Math.round(s * 1000)).toISOString().slice(11, 23), cues = [];
  for (const s of plan) {
    const texts = sentences(s).map(x => x.replace(/\[([A-Z])\]/g, "$1")), end = LEAD + s.voiced;
    let open = null;
    texts.forEach((text, i) => {
      const to = s.cues[i + 1] ?? end;
      if (open && (open.to - open.from < 1.5 || to - s.cues[i] < 1)) { open.text += " " + text; open.to = to; }
      else cues.push(open = { from: s.cues[i], to, text, start: s.start });
    });
  }
  writeFileSync(join(media, "exam-keys.vtt"), "WEBVTT\n\n" + cues.map(c => stamp(c.start + c.from) + " --> " + stamp(c.start + c.to) + " line:0\n" + c.text).join("\n\n") + "\n");
}

const spoken = voice(), screens = await capture(), plan = timeline(spoken), frames = await draw(screens, plan);
await film(frames, plan);
captions(plan);
writeFileSync(join(work, "plan.json"), JSON.stringify(plan, null, 1));
console.log(frames.length + " pictures, " + Math.round(plan.at(-1).start + plan.at(-1).length) + " seconds");
process.exit();
