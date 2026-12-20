-- Rolls back 007_academics. Drops scores, locks, comments and the assessment scheme: export results first.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DROP TABLE report_comments;
DROP TABLE result_locks;
DROP TABLE scores;
DROP FUNCTION guard_locked_scores();
DROP TABLE grading_bands;
DROP TABLE assessment_components;
DELETE FROM schema_migrations WHERE version = 7;
COMMIT;
