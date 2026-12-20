-- Removes only what 004 added. Deletes all school, membership and audit rows: export them first.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DROP POLICY schools_read ON schools;
DROP TABLE audit_log;
DROP TABLE school_memberships;
DROP TABLE schools;
DROP FUNCTION tenant_school();
DROP FUNCTION tenant_user();
DROP FUNCTION tenant_platform();
DELETE FROM schema_migrations WHERE version = 4;
COMMIT;
