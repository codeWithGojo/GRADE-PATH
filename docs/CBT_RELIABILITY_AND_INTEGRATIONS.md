# CBT reliability and integrations: what is real

## Exams

| Need | School Box (offline) | CBT centres (online) |
|---|---|---|
| Autosave | Every answer, to SQLite on the server PC | Every answer, to the server, about a second later |
| Connection drops | Answers queue on the phone and resend, also after a pause or signing in again | Answers queue on the computer and resend; tested in a browser |
| Refresh or restart | Exam resumes | Exam resumes with the same answers and time |
| Same answer sent twice | Saved once | Saved once |
| Clock and marking | On the server PC | On the server |
| Power cut | Paused time isn't lost; backups every 10 minutes once a folder is chosen, and the choice is remembered | Extra minutes from an invigilator |
| Whole site offline | Not affected | **The exam can't start or finish.** Use School Box where internet is poor. |
| Results to the cloud | Queued, once each | Already there |

**If time runs out while a candidate is offline**, answers still waiting on that computer may be too late. The invigilator can add
time once it reconnects, if the session is still running.

In School Box, answers that arrive after the exam ended change no mark, because the phone's word is the only proof of when they were chosen. The exam server writes
them in its activity log, the student is told how many, and the teacher sees "late answer" beside the name in Results. Nobody can accept them yet: that is the owner's decision.

### Answers School Box used to lose (fixed on `feat/phase-37-exam-safety`)

| What happened | Before | Now |
|---|---|---|
| Wi-Fi came back while the exam was paused | Lost | Sent when it starts again |
| Submit pressed just after Wi-Fi came back | Lost | Submit waits until they arrive |
| The exam server restarted | Lost | Sent after signing in again |
| Another student used the computer in between | Lost | Kept for the first student |
| Time ran out first | Lost, nobody told | Recorded; student and teacher told |

An answer that never reaches the exam server, because the phone is broken or never comes back, can't be recovered.

### Putting an exam backup back (`feat/phase-38-exam-restore`)

Backups, "Put exams back". The code is `school-box/src/exam-restore.js`. How to use it: `school-box/SCHOOL_BOX_SETUP.md`, section 7.

- The copy is brought to the computer and checked first: a School Box exam database, undamaged, complete, and not from a newer version. A refused file changes nothing.
- The exams in use are copied to `exam-copies` beside the database, then replaced in one step. School Box never deletes those copies.
- Remaining time is what it was when the copy was made. Answers saved after it aren't in it.
- The GradePath link, AI key, backup folder, theme and school name of the computer stay. Another school's copy is refused when both are linked. A link locked to the old computer is dropped, so a spare computer must be linked again.
- Results already on GradePath are sent again and recognised there. A paper finished differently after the restore shows as a conflict there; the first marks stay.
- It is written in the activity log.
- Also fixed: stopping the exam server from the window went on charging students for the time. Now it doesn't.

**Outstanding:** WAEC theory marking inside exams. The bank stores theory questions and marking points, but neither engine
collects or marks written answers. For now teachers can mark written work through Assignments. Also: results correction for
centres (School Box has it), and tests with a full hall of devices.

## Integrations

| Service | State |
|---|---|
| In-app notices | Working |
| Email (Resend) | Working code, **off in production** until `RESEND_API_KEY` and `MAIL_FROM` are set |
| WhatsApp, SMS | **Stubs. They send nothing**, and no screen offers them. |
| Paystack | Working code, tested with a pretend Paystack. **Not yet tried against Paystack's own test mode.** Off in production. |
| AI tutor (OpenAI) | Working code, off in production |
| Error log | Server logs only. No alerts. |
