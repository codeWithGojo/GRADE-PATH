import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../src/server.js";
import { Brand } from "../src/brand.js";

test("every colour gives readable text in light and dark, and the badge letter comes from the name", () => {
  for (const colour of ["#c8102e", "#ffff00", "#ffffff", "#000000", "#1b5e20", "#8ecae6", "#ff7f00", "#6a0dad"]) {
    for (const dark of [false, true]) {
      const s = Brand.shades(colour, dark);
      assert.ok(Brand.contrast(s.accent, "#ffffff") >= 4.5, colour + " button text");
      assert.ok(Brand.contrast(s.ink, dark ? "#1d1e22" : "#ffffff") >= 4.5, colour + " text");
      assert.ok(Brand.contrast(s.chrome, "#101114") >= 4.5, colour + " on the menu");
    }
  }
  assert.deepEqual(["Valencia College", "The Bells School", "St. Mary's", "  3rd Avenue", "Thebes", ""].map(Brand.letterFor), ["V", "B", "M", "3", "T", "G"]);
});

test("only safe pictures, colours and letters are saved", () => {
  const good = { name: "Valencia College", colour: "#C8102E" };
  assert.deepEqual(Brand.check(good).brand, { name: "Valencia College", colour: "#c8102e", shape: "tile", letters: "V", logo: "" });
  for (const bad of [{ name: "" }, { colour: "red" }, { letters: "<b>" }, { logo: "https://example.com/x.png" }, { logo: "data:image/svg+xml;base64,AAAA" }, { logo: "data:image/png;base64," + "A".repeat(400_000) }]) {
    assert.ok(Brand.check({ ...good, ...bad }).problem, JSON.stringify(bad).slice(0, 60));
  }
});

test("students see the school's look only while its plan is active, and only an admin can change it", async () => {
  let now = Date.UTC(2026, 11, 23);
  const box = createServer({ clock: () => now }), http = await box.listen(0, "127.0.0.1"), base = "http://127.0.0.1:" + http.address().port;
  const call = async (path, body, token) => {
    const response = await fetch(base + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body && JSON.stringify(body) });
    return { code: response.status, data: await response.json() };
  };
  try {
    box.service.addStaff({ loginId: "ADM-1", pin: "135790", name: "Admin", role: "admin" });
    box.service.addStaff({ loginId: "TCH-1", pin: "135790", name: "Teacher", role: "teacher" });
    const signIn = async loginId => (await call("/api/staff/login", { loginId, pin: "135790" })).data.token;
    const admin = await signIn("ADM-1"), teacher = await signIn("TCH-1");
    const design = { name: "Valencia College", colour: "#c8102e", shape: "shield", letters: "" };
    assert.equal((await call("/api/staff/brand", design)).code, 401);
    assert.equal((await call("/api/staff/brand", design, teacher)).code, 403);
    assert.equal((await call("/api/staff/brand", { ...design, colour: "x" }, admin)).code, 400);
    const saved = (await call("/api/staff/brand", { ...design, logo: "data:image/png;base64," + "A".repeat(100_000) }, admin)).data;
    assert.equal(saved.showing, false, "saved, but there is no plan");
    assert.equal((await call("/api/brand")).data.brand, null);

    const plan = brandingUntil => box.service.saveSetting("cloud", { secret: "s", school: { id: "a", name: "Valencia", brandingUntil } });
    plan(null); assert.equal((await call("/api/brand")).data.brand, null, "linked without a plan");
    plan(now + 86_400_000);
    assert.deepEqual(Object.keys((await call("/api/brand")).data.brand).sort(), ["colour", "letters", "logo", "name", "shape"], "nothing private is shown");
    assert.equal((await call("/api/brand")).data.brand.letters, "V");
    now += 2 * 86_400_000;
    assert.equal((await call("/api/brand")).data.brand, null, "the plan ended, even without internet");
    plan(now + 86_400_000);
    await call("/api/staff/brand", { on: false }, await signIn("ADM-1"));
    assert.equal((await call("/api/brand")).data.brand, null, "switched off by the admin");
    assert.equal(box.brand.status().design.name, "Valencia College", "the design is kept");
    box.service.saveSetting("cloud", { secret: "s", revoked: true, school: { brandingUntil: now * 2 } });
    assert.equal(box.brand.status().entitled, false);
  } finally { await box.close(); }
});
