-- Undoes 022. Candidates, mocks and their results are deleted, so back up first. Students' own practice is not touched.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);
DROP POLICY jamb_papers_read ON jamb_papers;
DROP POLICY jamb_mocks_read ON jamb_mocks;
DROP TABLE jamb_attempts, jamb_papers, jamb_mocks, jamb_candidates;
DROP FUNCTION guard_jamb_attempt();
DROP FUNCTION jamb_open_now(text, text);
DROP FUNCTION jamb_invited(text, integer, text, text);
DROP FUNCTION jamb_sees(text);
DELETE FROM notifications WHERE kind = 'jamb';
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('results', 'announcement', 'attendance', 'academic', 'assignment', 'fees', 'calendar', 'timetable', 'message', 'billing'));
DELETE FROM role_permissions WHERE permission = 'jamb.manage';
DELETE FROM permissions WHERE key = 'jamb.manage';
DELETE FROM schema_migrations WHERE version = 22;
COMMIT;
