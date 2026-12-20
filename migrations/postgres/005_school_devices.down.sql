-- Removes only what 005 added. Deletes devices, credentials and synced School Box results: export them first.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DROP TABLE sync_conflicts;
DROP TABLE exam_results;
DROP TABLE sync_batches;
DROP TABLE device_credentials;
DROP TABLE school_devices;
DROP FUNCTION credential_hash();
DROP TRIGGER schools_status_guard ON schools;
DROP FUNCTION guard_school_status();
DELETE FROM schema_migrations WHERE version = 5;
COMMIT;
