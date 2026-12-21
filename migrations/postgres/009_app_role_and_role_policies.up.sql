-- Production hardening. Additive only: no table, column or row is dropped or rewritten.
-- 1. The restricted runtime role gradepath_app (created NOLOGIN here; the owner gives it a password by hand, never in a
--    file) with only the table privileges the app needs. Audit and access logs, synced exam results and the migration
--    history are not editable by it at all, whatever the row-level policies say.
-- 2. Role-aware RESTRICTIVE policies: on top of "same school", Postgres itself now requires that
--      - school structure (sessions, terms, classes, subjects, class subjects, students, enrolments, assessment scheme,
--        grade bands) and result locks are written by an active owner/admin of the school;
--      - scores are written by an owner/admin or by the active teacher assigned to that class and subject;
--      - report comments are written by an owner/admin or by the student's form teacher for that term's session.
--    A parent, a removed teacher or a teacher of another subject is refused by the database, not only by the app.
--    Platform context (GradePath staff, checked in server/tenancy.mjs) still passes.
-- 3. Indexes for report cards, parent views and per-student result lookups.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

-- ---------- 1. runtime role ----------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gradepath_app') THEN
    CREATE ROLE gradepath_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT;
  ELSE
    -- Re-assert the safe attributes if someone created the role differently (LOGIN/password are left as they are).
    ALTER ROLE gradepath_app NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT;
  END IF;
END $$;

REVOKE CREATE ON SCHEMA gradepath FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA gradepath FROM gradepath_app;
GRANT USAGE ON SCHEMA gradepath TO gradepath_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA gradepath TO gradepath_app;
REVOKE INSERT, UPDATE, DELETE ON schema_migrations FROM gradepath_app;
REVOKE UPDATE, DELETE ON audit_log, guardian_access_log, exam_results FROM gradepath_app;
-- Tables added by later migrations get the ordinary DML grants; each migration must still enable and force RLS on
-- school tables (test/rls-coverage.test.mjs fails the build if one doesn't).
ALTER DEFAULT PRIVILEGES IN SCHEMA gradepath GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gradepath_app;

-- ---------- 2. role-aware policies ----------
-- True when the signed-in user (app.user_id) holds one of `wanted` as an active member of the school in context.
CREATE FUNCTION tenant_has_role(wanted text[]) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM school_memberships m
    WHERE m.school_id = tenant_school() AND m.user_id = tenant_user() AND m.status = 'active' AND m.role = ANY (wanted))
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['academic_sessions','terms','classes','subjects','class_subjects','students','enrolments',
                           'assessment_components','grading_bands','result_locks'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR INSERT WITH CHECK (tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin'']))', t || '_admin_insert', t);
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR UPDATE USING (tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin'']))
      WITH CHECK (tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin'']))', t || '_admin_update', t);
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR DELETE USING (tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin'']))', t || '_admin_delete', t);
  END LOOP;
END $$;

CREATE FUNCTION may_write_score(row_school text, row_class text, row_subject text) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR tenant_has_role(ARRAY['owner','admin']) OR (tenant_has_role(ARRAY['teacher']) AND EXISTS (
    SELECT 1 FROM class_subjects cs WHERE cs.school_id = row_school AND cs.class_id = row_class
      AND cs.subject_id = row_subject AND cs.teacher_id = tenant_user()))
$$;
CREATE POLICY scores_teacher_insert ON scores AS RESTRICTIVE FOR INSERT WITH CHECK (may_write_score(school_id, class_id, subject_id));
CREATE POLICY scores_teacher_update ON scores AS RESTRICTIVE FOR UPDATE USING (may_write_score(school_id, class_id, subject_id))
  WITH CHECK (may_write_score(school_id, class_id, subject_id));
CREATE POLICY scores_teacher_delete ON scores AS RESTRICTIVE FOR DELETE USING (may_write_score(school_id, class_id, subject_id));

CREATE FUNCTION may_write_comment(row_school text, row_term text, row_student text) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR tenant_has_role(ARRAY['owner','admin']) OR (tenant_has_role(ARRAY['teacher']) AND EXISTS (
    SELECT 1 FROM terms t JOIN enrolments e ON e.school_id = t.school_id AND e.session_id = t.session_id
      JOIN classes c ON c.school_id = e.school_id AND c.id = e.class_id
    WHERE t.school_id = row_school AND t.id = row_term AND e.student_id = row_student AND c.form_teacher_id = tenant_user()))
$$;
CREATE POLICY report_comments_form_insert ON report_comments AS RESTRICTIVE FOR INSERT WITH CHECK (may_write_comment(school_id, term_id, student_id));
CREATE POLICY report_comments_form_update ON report_comments AS RESTRICTIVE FOR UPDATE USING (may_write_comment(school_id, term_id, student_id))
  WITH CHECK (may_write_comment(school_id, term_id, student_id));
CREATE POLICY report_comments_form_delete ON report_comments AS RESTRICTIVE FOR DELETE USING (may_write_comment(school_id, term_id, student_id));

-- Announcements are posted and withdrawn by staff only.
CREATE POLICY announcements_staff_insert ON announcements AS RESTRICTIVE FOR INSERT
  WITH CHECK (tenant_platform() OR tenant_has_role(ARRAY['owner','admin','teacher']));
CREATE POLICY announcements_staff_update ON announcements AS RESTRICTIVE FOR UPDATE
  USING (tenant_platform() OR tenant_has_role(ARRAY['owner','admin','teacher']))
  WITH CHECK (tenant_platform() OR tenant_has_role(ARRAY['owner','admin','teacher']));
CREATE POLICY announcements_staff_delete ON announcements AS RESTRICTIVE FOR DELETE
  USING (tenant_platform() OR tenant_has_role(ARRAY['owner','admin','teacher']));

-- ---------- 3. indexes ----------
CREATE INDEX scores_student ON scores(school_id, term_id, student_id);
CREATE INDEX exam_results_cloud_student ON exam_results(school_id, student_id) WHERE student_id IS NOT NULL;
CREATE INDEX sync_conflicts_open ON sync_conflicts(school_id, at) WHERE resolved_at IS NULL;
CREATE INDEX enrolments_student ON enrolments(school_id, student_id);

INSERT INTO schema_migrations(version) VALUES (9);
COMMIT;
