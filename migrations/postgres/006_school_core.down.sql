-- Rolls back 006_school_core. Drops school records (sessions, terms, classes, subjects, students, enrolments, invites):
-- export them first. Phase 3 results stay; only their student link column goes.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
ALTER TABLE exam_results DROP CONSTRAINT exam_results_student;
ALTER TABLE exam_results DROP COLUMN student_id;
DROP TABLE school_invites;
DROP TABLE enrolments;
DROP TABLE students;
DROP TABLE class_subjects;
DROP TABLE subjects;
DROP TABLE classes;
DROP TABLE terms;
DROP TABLE academic_sessions;
DELETE FROM schema_migrations WHERE version = 6;
COMMIT;
