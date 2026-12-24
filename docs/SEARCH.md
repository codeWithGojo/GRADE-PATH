# Search

Ctrl+K (or Cmd+K), or the Search button, in School Box online and GradePath Student.

- **School Box online** finds pages, students, staff, guardians, applications, classes, programmes, courses, invoices, receipts and documents. Choosing one opens its page at that record.
- **GradePath Student** finds pages and study-note topics, on the device, with nothing sent anywhere.
- **What a person may see decides what they find.** `server/search.mjs` asks for the same permissions as each page, and the database's row rules apply as well. A teacher finds only their own students.
- **Off during a mock or an exam.**
- The words go in the body of a request, not in the address, so they don't end up in logs or history. At most 3,000 searches an hour for each person.

## Limits
- Staff without access to staff files find colleagues by sign-in name, because the database keeps staff files private.
- With 2,000 students on a test database an owner's search took 63 to 167 ms and a teacher's 17 to 32 ms. 20,000 has not been tried.
- It needs migration 026, for the documents. School Box offline has no search box.

Checks: `test/search.test.mjs`, `scripts/e2e-search.mjs`.
