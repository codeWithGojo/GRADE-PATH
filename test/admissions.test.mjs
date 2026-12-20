import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";

// The JAMB path mode must search the web and only show official JAMB or Nigerian university links.
test("admissions mode uses web search and keeps only official JAMB and .edu.ng sources", async () => {
  const config = settings({ OPENAI_API_KEY: "mock" });
  config.database = ":memory:";
  let sources = [];
  const { server } = createApp(config, async (target, request) => {
    assert.equal(new URL(target).hostname, "api.openai.com");
    const data = JSON.parse(request.body);
    assert.equal(data.tool_choice, "required");
    assert.deepEqual(data.tools, [{ type: "web_search" }]);
    const annotations = sources.map(url => ({ type: "url_citation", url, title: "Page" }));
    return Response.json({ output: [{ content: [{ type: "output_text", annotations, text: JSON.stringify({
      answer: "Medicine: English, Biology, Chemistry, Physics.", citations: [], questions: []
    }) }] }] });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const post = async (path, body, cookie = "") => {
    const response = await fetch(origin + path, { method: "POST", body: JSON.stringify(body),
      headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" } });
    return { code: response.status, data: await response.json(), cookie: response.headers.get("set-cookie") };
  };
  try {
    const { cookie } = await post("/api/register", { email: "jamb@example.test", password: "a-long-test-password" });
    const ask = { mode: "admissions", question: "I want to be a doctor. What JAMB subjects and which universities?" };
    sources = ["https://ibass.jamb.gov.ng/brochure", "https://unilag.edu.ng/admissions", "https://blog.example.com/cutoffs"];
    const found = await post("/api/tutor", ask, cookie.split(";")[0]);
    assert.equal(found.code, 200);
    assert.deepEqual(found.data.sources.map(s => s.url), sources.slice(0, 2));
    sources = ["https://blog.example.com/cutoffs"];
    const unverified = await post("/api/tutor", ask, cookie.split(";")[0]);
    assert.equal(unverified.data.sources.length, 0);
    assert.match(unverified.data.answer, /^I could not verify/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
