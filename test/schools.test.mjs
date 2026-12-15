import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const S = require("../schools.js");
const form = { school: "Bright Future College", name: "Mrs Okafor", phone: "+234 803 000 0000", students: "85", city: "Enugu", date: "2027-02-10" };

test("booking stays closed until the owner sets a contact address", () => {
  assert.equal(S.SCHOOL_CONTACT, "", "no real address is committed");
  assert.equal(S.bookingOpen, false);
  const closed = S.bookingLink(form);
  assert.equal(closed.ok, false);
  assert.deepEqual(closed.problems, ["Booking isn't open yet."]);
});

test("a complete form becomes a pre-filled email", () => {
  const result = S.bookingLink(form, "schools@example.test");
  assert.equal(result.ok, true);
  const url = new URL(result.href);
  assert.equal(url.protocol, "mailto:");
  assert.equal(url.pathname, "schools@example.test");
  assert.equal(url.searchParams.get("subject"), "Free mock day request: Bright Future College");
  const body = url.searchParams.get("body");
  assert.match(body, /SS3 students: 85/);
  assert.match(body, /Preferred date: 2027-02-10/);
  assert.match(body, /Phone: \+234 803 000 0000/);
});

test("missing or bad fields are reported and header injection is neutralised", () => {
  const bad = S.bookingLink({ school: "", name: "", phone: "abc", students: "0", date: "10/02/2027" }, "schools@example.test");
  assert.deepEqual(bad.problems, ["Enter the school's name.", "Enter a contact name.", "Enter a phone number we can call.",
    "Enter the number of SS3 students (1–2000).", "Choose a valid preferred date."]);
  const sneaky = S.bookingLink({ ...form, school: "X\r\nBcc: someone@evil.test" }, "schools@example.test");
  assert.equal(new URL(sneaky.href).searchParams.get("subject"), "Free mock day request: X Bcc: someone@evil.test");
  assert.equal(S.bookingLink({ ...form, date: "" }, "schools@example.test").ok, true, "date is optional");
  assert.equal(S.bookingLink(form, "not-an-email").ok, false);
});
