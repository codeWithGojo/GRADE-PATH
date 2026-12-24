-- What a member of staff wants to be told about, and how their own Today page is laid out. docs/STAFF_CHOICES.md.
-- Additive. Each row belongs to one person: nobody else at the school can read or change it.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

CREATE TABLE staff_choices (
  school_id text NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  muted text[] NOT NULL DEFAULT '{}' CHECK (muted <@ ARRAY['approval', 'decision', 'message']),
  emails text[] NOT NULL DEFAULT '{}' CHECK (emails <@ ARRAY['approval', 'decision', 'message']),
  today_order text[] NOT NULL DEFAULT '{}' CHECK (cardinality(today_order) <= 20),
  today_hidden text[] NOT NULL DEFAULT '{}' CHECK (cardinality(today_hidden) <= 20),
  updated_at bigint NOT NULL,
  PRIMARY KEY (school_id, user_id),
  CHECK (NOT emails && muted)
);
CREATE INDEX staff_choices_user ON staff_choices(user_id);

ALTER TABLE staff_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_choices FORCE ROW LEVEL SECURITY;
REVOKE ALL ON staff_choices FROM PUBLIC, gradepath_app;
GRANT SELECT, INSERT, UPDATE ON staff_choices TO gradepath_app;
-- The platform reads them only to decide whether to send an email.
CREATE POLICY staff_choices_read ON staff_choices FOR SELECT USING (tenant_platform() OR (school_id = tenant_school() AND user_id = tenant_user()));
CREATE POLICY staff_choices_insert ON staff_choices FOR INSERT WITH CHECK (school_id = tenant_school() AND user_id = tenant_user() AND (SELECT tenant_has_role(ARRAY['owner', 'admin', 'teacher'])));
CREATE POLICY staff_choices_update ON staff_choices FOR UPDATE USING (school_id = tenant_school() AND user_id = tenant_user())
  WITH CHECK (school_id = tenant_school() AND user_id = tenant_user() AND (SELECT tenant_has_role(ARRAY['owner', 'admin', 'teacher'])));

-- Two more kinds of notice (widens the check; every existing row still passes).
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('results', 'announcement', 'attendance', 'academic', 'assignment', 'fees', 'calendar', 'timetable', 'message', 'billing', 'jamb', 'approval', 'decision'));

INSERT INTO schema_migrations(version) VALUES (28);
COMMIT;
