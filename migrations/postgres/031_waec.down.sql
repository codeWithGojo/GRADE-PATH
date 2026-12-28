-- Undoes 031. THIS DELETES every reviewed WAEC question and its history, every student's saved WAEC papers and marks, and
-- every report of an error. Back up first and get the owner's written approval. No other table is touched.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DROP TABLE waec_flags, waec_marks, waec_attempts, waec_question_versions, waec_questions;
DELETE FROM schema_migrations WHERE version = 31;
COMMIT;
