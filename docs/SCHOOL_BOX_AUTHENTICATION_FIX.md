# School Box sign-in: copied PINs were refused

**Status:** fixed and tested on branch `feat/upgrade-1-school-box`, 22 Dec 2026.

## Cause

School Box signs in with numeric PINs. The control panel showed a reset PIN inside a sentence: "New PIN for ADMIN-1: … — write
it down now". On Windows, double-clicking a word also selects the space after it. The copied text was the PIN plus a space.
The field hides its content, the page sent it unchanged, and the server hashed the PIN with the space, so it never matched.
Typing the PIN worked because no space was added.

Reproduced in Chromium on Windows with a made-up PIN: the pasted value ended with character code 32 and was refused. The
same PIN copied from a table cell or login card, where nothing follows it, was accepted.

## Fix

| Where | Change |
|---|---|
| `school-box/src/credentials.js` | Removes white space and invisible marks from the **ends** of a PIN, and only if 4–8 digits remain. |
| `exam-service.js` `pinMatches` | Tries the exact input first. Only if that fails, tries the cleaned digits. |
| `server.js` | The wrong-PIN limit uses the cleaned login ID, so spaces can't be used to get extra tries. |
| Control panel and staff page | A new PIN is shown on its own with a Copy button. Sign-in has a Show PIN control. |

## Why this is not weaker

- A PIN is digits only when it is created, so a space is never part of one. No guess that failed before for being the wrong
  digits can succeed now.
- Inner characters are untouched: `135 790` is still refused.
- Hashing is unchanged (scrypt, a salt per person). Stored hashes are not rewritten and existing PINs keep working.
- One attempt counts once towards the limit of eight in 10 minutes.
- An unknown ID and a wrong PIN give the same message. PINs are never logged.

## Online passwords are different

GradePath web passwords may contain spaces, so they are **not** cleaned. They are compared exactly as entered, and tests
now cover leading and trailing spaces, special characters and Unicode.

## Tests

`school-box/test/pin-sign-in.test.js` (9) and `test/credentials.test.mjs`: typed, pasted with nine kinds of surrounding
characters, wrong values, lockout, accounts made earlier, a stored value with a real space, reset, change, and a real browser
copy and paste.

## Known limits

- Accented characters can be encoded in two ways. A web password typed on one system and pasted from another could differ.
  This was not reported and is not changed here.
- If someone's PIN is lost, it can't be recovered, only reset.
