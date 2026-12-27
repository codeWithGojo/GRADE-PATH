# Releasing migration 030 (approval limits)

Not applied anywhere yet. It adds two tables and four columns and replaces two functions; it changes no existing request.

1. Rehearse on a Neon copy of `production`: apply, undo, apply again. Delete the copy only with the owner's yes.
2. Take a snapshot of `production`, then apply 030. The website already running keeps working: with no limits set, the old way of approving still passes.
3. Merge and deploy the code, which expects version 30. Check `/api/health` and that Super Admin shows 30.

**Undo:** `030_approval_limits.down.sql`, after putting the older code back. It refuses while a request sent under a limit still waits, because anyone could then approve it. Limits and the record of
earlier steps are lost; requests and money are not.

**Number:** `feat/phase-27-nigeria-discovered` also has a 030. The migration runner refuses gaps, so this one couldn't be 031. That branch must renumber before it merges.
