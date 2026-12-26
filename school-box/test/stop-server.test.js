// Stopping must not wait for a browser that opened a connection and never used or finished it.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { connect } from "node:net";
import { createController } from "../src/controller.js";
import { closeServer } from "../src/close-server.js";

const open = async (port, text) => {
  const socket = connect(port, "127.0.0.1"); socket.on("error", () => {});
  await new Promise(resolve => socket.on("connect", resolve));
  if (text) socket.write(text);
  await new Promise(resolve => setTimeout(resolve, 200));
  return socket;
};

test("the exam server stops within seconds while a browser holds connections open", async () => {
  const box = createController({ databasePath: ":memory:", port: 0, withQuestionPack: false, autoSync: false });
  const { port } = await box.start();
  await open(port); await open(port, "POST /api/session/answer HTTP/1.1\r\nHost: x\r\nContent-Length: 50\r\n\r\n{");
  const from = Date.now(); await box.stop();
  assert.ok(Date.now() - from < 4000, "took " + (Date.now() - from) + " ms");
  assert.equal(box.status().running, false);
  assert.equal((await box.start()).running, true, "it starts again");
  await open(box.status().port, "POST /api/session/answer HTTP/1.1\r\nHost: x\r\nContent-Length: 50\r\n\r\n{");
  const closing = Date.now(); await box.close();
  assert.ok(Date.now() - closing < 4000, "closing took " + (Date.now() - closing) + " ms");
});

test("a request already being answered still gets its answer", async () => {
  const server = createServer((request, response) => setTimeout(() => response.end("saved"), 500));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const answer = fetch("http://127.0.0.1:" + server.address().port).then(response => response.text());
  await new Promise(resolve => setTimeout(resolve, 150));
  await closeServer(server);
  assert.equal(await answer, "saved");
});
