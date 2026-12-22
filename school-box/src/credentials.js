// Sign-in input rules for School Box.
//
// A PIN is digits only: every way of creating one enforces it. So white space around a PIN can only come from copying it
// (Windows adds a trailing space when you double-click a word). It is never part of the PIN, and ignoring it does not
// make a PIN easier to guess. This must NOT be reused for passwords, where a space can be a real character.
const EDGE = "[\\s\\u00a0\\u00ad\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u2069\\ufeff]+"; // white space and invisible marks
const EDGES = new RegExp("^" + EDGE + "|" + EDGE + "$", "g");

/* The digits of a pasted PIN, or null when it is not a PIN once the edges are removed. Inner characters are never touched. */
export function pinDigits(value) {
  const digits = String(value ?? "").replace(EDGES, "");
  return /^\d{4,8}$/.test(digits) ? digits : null;
}

/* Login IDs are letters, digits and dashes and are stored in capitals. Also the key for the wrong-PIN limit, so adding
   spaces to an ID can't be used to get extra tries. */
export function normalLoginId(value) {
  return String(value ?? "").replace(EDGES, "").toUpperCase().slice(0, 64);
}
