-- Undoes 019. Loses Super Admin staff, settings, support tickets and announcements, so back up first.
-- Schools still waiting or refused become suspended: closed to everyone, with nothing deleted.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);
CREATE OR REPLACE FUNCTION tenant_module(wanted text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT coalesce((SELECT m.enabled FROM school_modules m WHERE m.school_id = tenant_school() AND m.module = wanted), wanted <> 'programmes' OR is_tertiary(tenant_school()))
$$;
DROP FUNCTION tenant_entitled(text);
DROP FUNCTION school_plan(text);
DROP TABLE school_entitlements;
ALTER TABLE billing_plans DROP COLUMN modules_off;
DROP TABLE platform_announcements;
DROP TABLE support_messages;
DROP TABLE support_tickets;
DROP FUNCTION guard_support_ticket();
DROP SEQUENCE support_number_seq;
ALTER POLICY schools_may_insert ON schools WITH CHECK (tenant_platform() OR (status = 'active' AND school_is_new()));
DROP TRIGGER schools_new_guard ON schools;
CREATE OR REPLACE FUNCTION guard_school_status() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT tenant_platform() THEN
    RAISE EXCEPTION 'Only GradePath can change a school''s status' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
UPDATE schools SET status = 'suspended' WHERE status IN ('pending', 'rejected');
DROP INDEX schools_status;
ALTER TABLE schools DROP CONSTRAINT schools_status_check, DROP COLUMN contact_phone, DROP COLUMN place, DROP COLUMN about, DROP COLUMN review_note,
  DROP COLUMN submitted_at, DROP COLUMN reviewed_at, DROP COLUMN reviewed_by;
ALTER TABLE schools ADD CONSTRAINT schools_status_check CHECK (status IN ('active', 'suspended', 'closed'));
DROP TABLE platform_settings;
ALTER TABLE users DROP COLUMN suspended_at, DROP COLUMN suspend_reason;
DROP TABLE platform_recovery_codes;
DROP TABLE platform_sessions;
DROP TABLE platform_staff;
DROP FUNCTION guard_platform_staff();
DELETE FROM schema_migrations WHERE version = 19;
COMMIT;
