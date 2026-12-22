-- Manual, reviewed rollback of 011. THIS DELETES every CBT centre record (centres, labs, candidates, bookings, attempts,
-- incidents). Audit entries stay, without the centre link. Export first and get the owner's written approval.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DROP POLICY IF EXISTS audit_centre_insert ON audit_log;
DROP POLICY IF EXISTS audit_centre_read ON audit_log;
ALTER TABLE audit_log DROP COLUMN IF EXISTS centre_id;
DROP TABLE IF EXISTS centre_incidents, centre_staffing, centre_attempts, centre_bookings, centre_candidates, centre_sessions, centre_exams, centre_questions,
  device_maintenance, centre_devices, centre_labs, centre_invites, centre_members, centres CASCADE;
DROP FUNCTION IF EXISTS centre_session_guard(), centre_is_new(), centre_has_role(text[]), tenant_centre();
DELETE FROM schema_migrations WHERE version = 11;
COMMIT;
