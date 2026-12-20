-- Rolls back 008_guardians. Drops guardians, their links and consent records, invites, announcements, notifications
-- and the guardian access log: export them first (consent and access records may need to be kept).
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DROP TABLE guardian_access_log;
DROP TABLE notifications;
DROP TABLE announcements;
DROP TABLE guardian_invites;
DROP TABLE guardian_links;
DROP TABLE guardians;
DELETE FROM schema_migrations WHERE version = 8;
COMMIT;
