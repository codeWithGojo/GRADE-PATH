-- Manual, reviewed rollback of 015. Take a backup branch and the owner's written approval first
-- (docs/DATABASE_BACKUP_AND_RECOVERY.md). THIS DELETES the school's own roles and every role given since 015. Duties set
-- before 015 come back as they were then. Administrators get their old access to everything, including fees, back.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

CREATE FUNCTION tenant_has_duty(wanted text) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR tenant_has_role(ARRAY['owner','admin']) OR (tenant_has_role(ARRAY['teacher']) AND EXISTS (
    SELECT 1 FROM staff_profiles p WHERE p.school_id = tenant_school() AND p.user_id = tenant_user()
      AND p.employment_status = 'active' AND wanted = ANY (p.duties)))
$$;
CREATE OR REPLACE FUNCTION may_write_score(row_school text, row_class text, row_subject text) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR tenant_has_role(ARRAY['owner','admin']) OR (tenant_has_role(ARRAY['teacher']) AND EXISTS (
    SELECT 1 FROM class_subjects cs WHERE cs.school_id = row_school AND cs.class_id = row_class
      AND cs.subject_id = row_subject AND cs.teacher_id = tenant_user()))
$$;
CREATE OR REPLACE FUNCTION may_write_comment(row_school text, row_term text, row_student text) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR tenant_has_role(ARRAY['owner','admin']) OR (tenant_has_role(ARRAY['teacher']) AND EXISTS (
    SELECT 1 FROM terms t JOIN enrolments e ON e.school_id = t.school_id AND e.session_id = t.session_id
      JOIN classes c ON c.school_id = e.school_id AND c.id = e.class_id
    WHERE t.school_id = row_school AND t.id = row_term AND e.student_id = row_student AND c.form_teacher_id = tenant_user()))
$$;
CREATE OR REPLACE FUNCTION may_mark_class(cid text) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_has_duty('attendance') OR (tenant_has_role(ARRAY['teacher']) AND EXISTS (
    SELECT 1 FROM classes c WHERE c.id = cid AND c.school_id = tenant_school() AND c.form_teacher_id = tenant_user()))
$$;
CREATE OR REPLACE FUNCTION may_grade(aid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM assignments a WHERE a.id = aid AND may_write_score(a.school_id, a.class_id, a.subject_id))
$$;
CREATE OR REPLACE FUNCTION is_message_staff(sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR tenant_has_role(ARRAY['owner','admin']) OR (tenant_has_role(ARRAY['teacher']) AND EXISTS (
    SELECT 1 FROM enrolments e JOIN terms t ON t.session_id = e.session_id AND t.is_current AND t.school_id = e.school_id
      JOIN classes c ON c.id = e.class_id WHERE e.student_id = sid AND e.school_id = tenant_school() AND c.form_teacher_id = tenant_user()))
$$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('academic_sessions', '_admin', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])'),
    ('terms', '_admin', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])'),
    ('classes', '_admin', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])'),
    ('subjects', '_admin', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])'),
    ('class_subjects', '_admin', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])'),
    ('assessment_components', '_admin', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])'),
    ('grading_bands', '_admin', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])'),
    ('result_locks', '_admin', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])'),
    ('enrolments', '_admin', 'tenant_has_duty(''admissions'')', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])'),
    ('staff_profiles', '_role', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])', 'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])'),
    ('admission_forms', '_role', 'tenant_has_duty(''admissions'')', 'tenant_has_duty(''admissions'')'),
    ('student_movements', '_role', 'tenant_has_duty(''admissions'')', 'tenant_has_duty(''admissions'')'),
    ('student_link_codes', '_role', 'tenant_has_duty(''admissions'')', 'tenant_has_duty(''admissions'')'),
    ('staff_attendance', '_role', 'tenant_has_duty(''attendance'')', 'tenant_has_duty(''attendance'')'),
    ('rooms', '_role', 'tenant_has_duty(''timetable'')', 'tenant_has_duty(''timetable'')'),
    ('timetable_periods', '_role', 'tenant_has_duty(''timetable'')', 'tenant_has_duty(''timetable'')'),
    ('timetables', '_role', 'tenant_has_duty(''timetable'')', 'tenant_has_duty(''timetable'')'),
    ('timetable_lessons', '_role', 'tenant_has_duty(''timetable'')', 'tenant_has_duty(''timetable'')'),
    ('calendar_events', '_role', 'tenant_has_duty(''calendar'')', 'tenant_has_duty(''calendar'')'),
    ('fee_items', '_role', 'tenant_has_duty(''finance'')', 'tenant_has_duty(''finance'')'),
    ('invoices', '_role', 'tenant_has_duty(''finance'')', 'tenant_has_duty(''finance'')'),
    ('invoice_lines', '_role', 'tenant_has_duty(''finance'')', 'tenant_has_duty(''finance'')'),
    ('fee_payments', '_role', 'tenant_has_duty(''finance'')', 'tenant_has_duty(''finance'')'),
    ('assignments', '_role', 'may_write_score(school_id, class_id, subject_id)', 'may_write_score(school_id, class_id, subject_id)'),
    ('learning_resources', '_role', 'may_write_score(school_id, class_id, subject_id)', 'may_write_score(school_id, class_id, subject_id)')
  ) AS rules(tbl, prefix, cond, del) LOOP
    EXECUTE format('ALTER POLICY %I ON %I WITH CHECK (%s)', r.tbl || r.prefix || '_insert', r.tbl, r.cond);
    EXECUTE format('ALTER POLICY %I ON %I USING (%s) WITH CHECK (%s)', r.tbl || r.prefix || '_update', r.tbl, r.cond, r.cond);
    EXECUTE format('ALTER POLICY %I ON %I USING (%s)', r.tbl || r.prefix || '_delete', r.tbl, r.del);
  END LOOP;
END $$;
DROP POLICY students_campus_read ON students;
ALTER POLICY students_admin_insert ON students WITH CHECK (tenant_has_duty('admissions'));
ALTER POLICY students_admin_update ON students USING (tenant_has_duty('admissions')) WITH CHECK (tenant_has_duty('admissions'));
ALTER POLICY students_admin_delete ON students USING (tenant_platform() OR tenant_has_role(ARRAY['owner','admin']));
ALTER POLICY applications_open_insert ON applications WITH CHECK (
  tenant_has_duty('admissions') OR (status = 'submitted' AND token_hash = credential_hash()
    AND EXISTS (SELECT 1 FROM admission_forms f WHERE f.school_id = applications.school_id AND f.is_open)));
ALTER POLICY applications_read ON applications USING (tenant_has_duty('admissions') OR token_hash = credential_hash());
ALTER POLICY applications_role_update ON applications USING (tenant_has_duty('admissions')) WITH CHECK (tenant_has_duty('admissions'));
ALTER POLICY link_codes_read ON student_link_codes USING (tenant_has_duty('admissions') OR token_hash = credential_hash());
ALTER POLICY files_insert ON school_files WITH CHECK (verified = 'pending' AND (
  (application_id IS NOT NULL AND EXISTS (SELECT 1 FROM applications a WHERE a.id = application_id AND a.status IN ('submitted', 'reviewing')))
  OR (assignment_id IS NOT NULL AND may_grade(assignment_id))
  OR (submission_id IS NOT NULL AND EXISTS (SELECT 1 FROM submissions s WHERE s.id = submission_id AND s.score IS NULL AND is_own_student(s.student_id)))
  OR (resource_id IS NOT NULL AND EXISTS (SELECT 1 FROM learning_resources r WHERE r.id = resource_id AND may_write_score(r.school_id, r.class_id, r.subject_id)))));
ALTER POLICY files_update ON school_files USING (application_id IS NOT NULL AND tenant_has_duty('admissions'))
  WITH CHECK (application_id IS NOT NULL AND tenant_has_duty('admissions'));
ALTER POLICY files_delete ON school_files USING (
  (assignment_id IS NOT NULL AND may_grade(assignment_id))
  OR (submission_id IS NOT NULL AND EXISTS (SELECT 1 FROM submissions s WHERE s.id = submission_id AND s.score IS NULL AND is_own_student(s.student_id)))
  OR (resource_id IS NOT NULL AND EXISTS (SELECT 1 FROM learning_resources r WHERE r.id = resource_id AND may_write_score(r.school_id, r.class_id, r.subject_id))));
ALTER POLICY staff_attendance_read ON staff_attendance USING (tenant_has_duty('attendance') OR user_id = tenant_user());
ALTER POLICY staff_profiles_read ON staff_profiles USING (
  tenant_platform() OR tenant_has_role(ARRAY['owner','admin']) OR user_id = tenant_user());
ALTER POLICY invoices_read ON invoices USING (tenant_has_duty('finance') OR is_linked_student(student_id));
ALTER POLICY fee_payments_read ON fee_payments USING (tenant_has_duty('finance') OR is_linked_student(student_id));
ALTER POLICY audit_read ON audit_log USING (tenant_platform() OR school_id = tenant_school());

ALTER POLICY announcements_staff_insert ON announcements WITH CHECK (tenant_platform() OR tenant_has_role(ARRAY['owner','admin','teacher']));
ALTER POLICY announcements_staff_update ON announcements USING (tenant_platform() OR tenant_has_role(ARRAY['owner','admin','teacher'])) WITH CHECK (tenant_platform() OR tenant_has_role(ARRAY['owner','admin','teacher']));
ALTER POLICY announcements_staff_delete ON announcements USING (tenant_platform() OR tenant_has_role(ARRAY['owner','admin','teacher']));
DROP POLICY guardians_may_insert ON guardians; DROP POLICY guardians_may_update ON guardians;
DROP POLICY guardian_links_may_insert ON guardian_links; DROP POLICY guardian_links_may_update ON guardian_links;
DROP POLICY guardian_invites_may_insert ON guardian_invites;

DROP TRIGGER fee_payments_reversal ON fee_payments;
DROP POLICY campuses_may_insert ON campuses; DROP POLICY campuses_may_update ON campuses;
DROP POLICY departments_may_insert ON departments; DROP POLICY departments_may_update ON departments;
DROP POLICY school_modules_may_insert ON school_modules; DROP POLICY school_modules_may_update ON school_modules;
DROP POLICY schools_may_insert ON schools; DROP POLICY schools_may_update ON schools;
DROP POLICY memberships_may_insert ON school_memberships; DROP POLICY memberships_may_update ON school_memberships; DROP POLICY memberships_may_delete ON school_memberships;
DROP POLICY school_invites_may_insert ON school_invites; DROP POLICY school_invites_may_update ON school_invites;
REVOKE UPDATE (accepted_by, accepted_at, revoked_at) ON school_invites FROM gradepath_app;
GRANT UPDATE ON school_invites TO gradepath_app;
-- An open invite for a role that is going away would otherwise bring someone in as an ordinary teacher.
UPDATE school_invites SET revoked_at = (extract(epoch FROM now()) * 1000)::bigint WHERE role_id IS NOT NULL AND accepted_at IS NULL AND revoked_at IS NULL;
ALTER TABLE school_invites DROP COLUMN role_id, DROP COLUMN campus_id, DROP COLUMN department_id;
DROP TABLE role_assignments, role_permissions, roles, permissions CASCADE;
DROP FUNCTION fee_payment_reversal(), my_invite(text, text, text, text), school_is_new(), is_owner(text), may_teach(text, text), is_form_teacher(text), teaches(text, text),
  student_campus(text), class_campus(text), tenant_campus_limited(), tenant_campuses(), may_grant(text, text, text), held_covers(text, text, text), tenant_scope(text[]), tenant_wide(text[]), tenant_can(text[]),
  tenant_grants(), held_grants();
DELETE FROM schema_migrations WHERE version = 15;
COMMIT;
