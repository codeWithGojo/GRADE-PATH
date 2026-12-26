/* A school's own look: its name, colour and logo, in place of GradePath's. Used by the exam page, the staff page,
   the Study room and GradePath Student, and by the server to check what an admin saves.
   With no uploaded logo, the school's letter is drawn on a badge in its colour (Valencia College: a red V). */
(function (root) {
  "use strict";
  const SHAPES = ["tile", "shield", "circle"];
  const LOGO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/, LOGO_LIMIT = 300_000;
  const WHITE = "#ffffff", INK = "#1b1b1f";

  /* ---------- colour: every shade is worked out so text stays readable whatever colour a school picks ---------- */
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const hex = parts => "#" + parts.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, share) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * share)); };
  const light = colour => { const [r, g, b] = rgb(colour).map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  /* The nearest shade towards `end` that reads against every colour in `on`. */
  function readable(colour, end, on, ratio = 4.5) {
    for (let share = 0; share < 1; share += 0.04) { const shade = mix(colour, end, share); if (on.every(back => contrast(shade, back) >= ratio)) return shade; }
    return end;
  }
  function shades(colour, dark) {
    const paper = dark ? "#142032" : WHITE;
    /* White text sits on the accent everywhere, so it must be deep enough in both themes. */
    const accent = readable(colour, "#000000", [WHITE]);
    return {
      accent, hover: mix(accent, "#000000", 0.14), active: mix(accent, "#000000", 0.28),
      ink: dark ? readable(colour, WHITE, ["#1d2b41", "#142032"]) : readable(accent, "#000000", [mix(accent, WHITE, 0.92), WHITE]),
      soft: mix(accent, paper, dark ? 0.8 : 0.92), soft2: mix(accent, paper, dark ? 0.68 : 0.84),
      chrome: readable(colour, WHITE, ["#101c2e", "#21334c"])
    };
  }

  const letterFor = name => (/[A-Za-z0-9]/.exec(String(name || "").normalize("NFKD").replace(/^\s*(the|st\.?|saint)\s+(?=\S)/i, "")) || ["G"])[0].toUpperCase();

  /* What an admin sent, checked. Returns { brand } or { problem }. */
  function check(input = {}) {
    const name = String(input.name || "").trim().replace(/\s+/g, " ").slice(0, 60);
    if (!name) return { problem: "Enter your school's name." };
    const colour = String(input.colour || "").toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(colour)) return { problem: "Choose a colour." };
    const shape = SHAPES.includes(input.shape) ? input.shape : "tile";
    const letters = String(input.letters || "").trim().toUpperCase();
    if (letters && !/^[A-Z0-9]{1,3}$/.test(letters)) return { problem: "Use 1 to 3 letters or numbers on the badge." };
    const logo = String(input.logo || "");
    if (logo && logo.length > LOGO_LIMIT) return { problem: "That picture is too big. Use one under 200 KB." };
    if (logo && !LOGO.test(logo)) return { problem: "Upload the logo as a PNG, JPEG or WebP picture." };
    return { brand: { name, colour, shape, letters: letters || letterFor(name), logo } };
  }

  /* ---------- the badge ---------- */
  const PATHS = { tile: "M15 0H49A15 15 0 0 1 64 15V49A15 15 0 0 1 49 64H15A15 15 0 0 1 0 49V15A15 15 0 0 1 15 0Z", circle: "M32 0A32 32 0 1 1 32 64A32 32 0 1 1 32 0Z", shield: "M32 0C40 6 50 8 60 8V32C60 48 48 59 32 64C16 59 4 48 4 32V8C14 8 24 6 32 0Z" };
  function badge(brand, doc = root.document) {
    if (brand.logo) { const img = doc.createElement("img"); img.src = brand.logo; img.alt = ""; img.className = "school-badge"; return img; }
    const NS = "http://www.w3.org/2000/svg", make = (tag, attrs) => { const node = doc.createElementNS(NS, tag); for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value); return node; };
    const svg = make("svg", { viewBox: "0 0 64 64", class: "school-badge", "aria-hidden": "true" });
    const size = [0, 44, 32, 24][brand.letters.length];
    const text = make("text", { x: 32, y: (brand.shape === "shield" ? 30 : 32) + size * 0.36, "text-anchor": "middle", "font-size": size, "font-weight": 800, "font-family": "Georgia, 'Times New Roman', serif", stroke: "none",
      fill: contrast(WHITE, brand.colour) >= 3 ? WHITE : INK });
    text.textContent = brand.letters;
    svg.append(make("path", { d: PATHS[brand.shape] || PATHS.tile, fill: brand.colour, stroke: "none" }), text);
    return svg;
  }

  /* Puts the school's badge and name where GradePath's logo is, and its colour in place of GradePath's red. */
  const TOKENS = {
    box: s => ({ "--brand": s.accent, "--brand-ink": s.ink, "--solid": s.accent, "--solid-hover": s.hover, "--on-solid": WHITE, "--solid-soft": s.soft, "--light": s.chrome, "--night-solid": WHITE, "--night-solid-hover": "#dfe5ee" }),
    site: s => ({ "--accent": s.accent, "--accent-hover": s.hover, "--accent-active": s.active, "--accent-ink": s.ink, "--accent-soft": s.soft, "--accent-soft-2": s.soft2, "--chrome-accent": s.chrome })
  };
  function apply(brand, { tokens = "box", logos = ".brand", isDark } = {}) {
    const doc = root.document, page = doc.documentElement;
    isDark ||= () => page.dataset.theme === "dark";
    if (!brand) return;
    const paint = () => { for (const [key, value] of Object.entries(TOKENS[tokens](shades(brand.colour, isDark())))) for (const node of tokens === "site" ? [page, doc.body] : [page]) node?.style.setProperty(key, value); };
    paint();
    new MutationObserver(paint).observe(page, { attributes: true, attributeFilter: ["data-theme"] });
    for (const host of doc.querySelectorAll(logos)) {
      const name = doc.createElement("span"), credit = doc.createElement("small"), words = doc.createElement("span");
      words.className = "school-words"; name.className = "school-name"; name.textContent = brand.name;
      credit.textContent = "Powered by GradePath"; words.append(name, credit);
      host.classList.add("school-brand"); host.setAttribute("aria-label", brand.name + ", powered by GradePath");
      host.replaceChildren(badge(brand, doc), words);
    }
  }

  const api = { SHAPES, check, shades, contrast, letterFor, badge, apply };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GradePathBrand = api;
})(globalThis);
