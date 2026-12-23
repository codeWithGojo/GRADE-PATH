-- Manual, reviewed rollback of 013. THIS DELETES every student's saved practice, bookmarks, mistake notebook and
-- leaderboard membership. Get the owner's written approval first. No other table is touched.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DROP TABLE IF EXISTS practice_board_answers, practice_board_members CASCADE;
DROP FUNCTION IF EXISTS is_student_here();
DROP TABLE IF EXISTS practice_mistakes, practice_bookmarks, practice_answers, practice_attempts, practice_sessions CASCADE;
DELETE FROM schema_migrations WHERE version = 13;
COMMIT;
