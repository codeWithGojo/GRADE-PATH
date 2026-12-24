-- Undoes 027. The details on invites nobody has accepted yet are lost; the invites still work. Staff records are untouched.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);
ALTER POLICY staff_profiles_role_insert ON staff_profiles WITH CHECK (tenant_platform() OR (held_covers('staff.manage', campus_id, department_id) AND (NOT is_owner(user_id) OR user_id = tenant_user())));
DROP FUNCTION my_invite_record(staff_profiles);
DROP POLICY school_invites_read ON school_invites;
ALTER TABLE school_invites DROP CONSTRAINT school_invites_details, DROP COLUMN details;
DELETE FROM schema_migrations WHERE version = 27;
COMMIT;
