# GradePath Student and school branding

## GradePath Student

A Windows app for a student's own computer. It needs no internet and no account.

- **Read:** study notes for 16 JAMB subjects, laws, formulas and Nigerian History.
- **Practise and take mocks:** the Practice Centre and the JAMB CBT mock, with every syllabus question. Questions no teacher has reviewed are labelled as drafts.
- **School exam:** the student types the address on the School Box screen. The exam opens in its own window on the school's network.
- **Study Pal** answers from GradePath's library, not an AI.

Work is saved on that computer only, and is lost if the app's data is deleted. **Export study data** backs up results, plans and notes, but not practice history.

| Part | File |
|---|---|
| Answers every address the window asks for | `school-box/student/app.js` |
| Windows, updates, exam window | `school-box/student/main.mjs` |
| Top bar, joining a school, quick start | `school-box/student/bar.js` |
| Packaging | `school-box/student/builder.cjs` |

Try it: `cd school-box`, `npm run copy-shared`, `npm run student`. Build the installer: `npm run dist:student` (goes to `dist-student/`).

It shares School Box's version and release tag. School Box updates from `latest.yml` and the student app from `student.yml`.

## A school's own badge, name and colour

An admin sets it on the staff page, under **Settings**: a colour, 1 to 3 letters on a square, shield or circle, or an uploaded logo.
"Valencia College" in red gives a red V. "Powered by GradePath" stays under the name.

It shows on the exam page, the staff page, in the Study room, and in GradePath Student after the student joins the school.

- **Plan:** anyone can design it. Students see it only while the school's GradePath plan (paid or trial) is active. An organisation's plan covers its schools.
- **How the box knows:** GradePath sends the plan's end date (`brandingUntil`) each time a linked box syncs. The box checks the date itself, so days without internet are fine.
- **When the plan ends:** GradePath's look comes back. The design is kept.
- **Any colour works:** shades are worked out so text stays readable in light and dark (`school-box/public/brand.js`).
- **Student app:** keeps the look for 90 days after it last saw the school's box.

No database change was needed. The website itself still shows GradePath's logo to every school; changing that needs a new column in production.
