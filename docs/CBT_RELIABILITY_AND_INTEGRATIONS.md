# CBT reliability and integrations: what is real

## Exams

| Need | School Box (offline) | CBT centres (online) |
|---|---|---|
| Autosave | Every answer, to SQLite on the server PC | Every answer, to the server, about a second later |
| Connection drops | Answers queue on the phone and resend | Answers queue on the computer and resend; tested in a browser |
| Refresh or restart | Exam resumes | Exam resumes with the same answers and time |
| Same answer sent twice | Saved once | Saved once |
| Clock and marking | On the server PC | On the server |
| Power cut | Paused time isn't lost; backups every 10 minutes once a folder is chosen | Extra minutes from an invigilator |
| Whole site offline | Not affected | **The exam can't start or finish.** Use School Box where internet is poor. |
| Results to the cloud | Queued, once each | Already there |

**If time runs out while a candidate is offline**, answers still waiting on that computer may be too late. The invigilator can add
time once it reconnects, if the session is still running.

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
