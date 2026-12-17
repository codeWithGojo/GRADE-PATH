# Working rules for Claude on GradePath

Usage can be cut off at any moment. Work in checkpoints:

1. After every finished task: commit to the current feature branch and update `PROGRESS.md`
   (what is done, the exact next step, open questions, the current branch name).
2. Do not leave half-written files uncommitted for long; commit with a `WIP:` message if needed.
3. Near a limit, or on a very long task: stop at a clean checkpoint, update `PROGRESS.md` and `STATUS.md`,
   and tell the owner "Paused at checkpoint".
4. On "resume" or a new session: read `PROGRESS.md`, `STATUS.md`, `PLAN.md`; run `git status` and
   `git log --oneline -10`; confirm where work stopped; continue from the exact next step without redoing finished work.
5. If something breaks: run the tests, `git revert` only the broken commit (never delete branches or force-push),
   note it in `PROGRESS.md`, then continue.

Project rules: one branch per phase (`feat/phase-N-...`), never push to `main` or deploy to production,
run `npm run lint`, `npm test` and `npm run build` after every step, never commit secrets, Paystack test keys only.
Ask the owner before adding paid services, changing the production schema, deleting data or files, or changing pricing copy.
The roadmap ("GradePath product roadmap" Claude Doc) is the source of truth.
