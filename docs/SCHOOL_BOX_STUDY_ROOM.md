# School Box: Study room and assistant

## Study room
- Students sign in on the exam page and press **Open the Study room**. It is the GradePath site, served by School Box with no internet.
- It runs on the port after the exam port (3000 → 3001). If a firewall lists ports, allow both.
- Each student's work is saved on the exam server (and in its backups), so it follows them to any device. Two devices at once: the older copy is refused, not merged.
- While **any** exam is open or paused, the room and the assistant are closed for everyone. Work on screen is saved first.
- Admins turn it on or off on the staff page: Settings → Study room.
- Accounts, payments, parent, school, CBT centre and exam-hall pages are left out: they need GradePath online.

## Study assistant
Used in this order:
1. **The school's own OpenAI key.** Added in the School Box window → Study room. Encrypted with Windows, never sent to other devices or shown again. OpenAI bills the school.
2. **The GradePath link.** If the box is linked under GradePath online. Needs `OPENAI_API_KEY` on the site. Limits: `AI_BOX_LIMIT` (one box a day, 50) and `AI_BOX_TOTAL_LIMIT` (all boxes a day, 200).
3. **Offline.** Searches GradePath's own questions and formulas. It says it is not the AI, and isn't counted.

Each student gets 20 AI questions a day (change it in Settings). A question goes out without the student's name; what the student types is sent as typed. Failed questions aren't counted.

## Building
`npm run copy-shared` builds the site into `school-box/shared/site`. From the repo, run `npm run build` first; without `dist/` the Study room shows as not available.
