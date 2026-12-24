-- Undoes 028. Staff lose their notification and Today choices, and the notices about approvals. The requests themselves are untouched.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);
DELETE FROM notifications WHERE kind IN ('approval', 'decision');
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('results', 'announcement', 'attendance', 'academic', 'assignment', 'fees', 'calendar', 'timetable', 'message', 'billing', 'jamb'));
DROP TABLE staff_choices;
DELETE FROM schema_migrations WHERE version = 28;
COMMIT;
