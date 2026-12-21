-- Manual, reviewed rollback of 009. Removes the role-aware policies, helper functions and indexes; keeps every row.
-- The gradepath_app role and its grants stay (dropping a role in use would cut off the app); remove it by hand only
-- after DATABASE_URL points elsewhere: REASSIGN/DROP OWNED BY gradepath_app; DROP ROLE gradepath_app;
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['academic_sessions','terms','classes','subjects','class_subjects','students','enrolments',
                           'assessment_components','grading_bands','result_locks'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_admin_insert', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_admin_update', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_admin_delete', t);
  END LOOP;
END $$;
DROP POLICY IF EXISTS scores_teacher_insert ON scores;
DROP POLICY IF EXISTS scores_teacher_update ON scores;
DROP POLICY IF EXISTS scores_teacher_delete ON scores;
DROP POLICY IF EXISTS report_comments_form_insert ON report_comments;
DROP POLICY IF EXISTS report_comments_form_update ON report_comments;
DROP POLICY IF EXISTS report_comments_form_delete ON report_comments;
DROP POLICY IF EXISTS announcements_staff_insert ON announcements;
DROP POLICY IF EXISTS announcements_staff_update ON announcements;
DROP POLICY IF EXISTS announcements_staff_delete ON announcements;
DROP FUNCTION IF EXISTS may_write_comment(text, text, text);
DROP FUNCTION IF EXISTS may_write_score(text, text, text);
DROP FUNCTION IF EXISTS tenant_has_role(text[]);
DROP INDEX IF EXISTS scores_student;
DROP INDEX IF EXISTS exam_results_cloud_student;
DROP INDEX IF EXISTS sync_conflicts_open;
DROP INDEX IF EXISTS enrolments_student;
DELETE FROM schema_migrations WHERE version = 9;
COMMIT;
