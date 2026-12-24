-- A signed-in person can read a school's rows only if they belong to that school: staff, a student with a linked login, or a guardian.
-- Until now the server checked this before naming the school and the database took its word (audit finding 13).
-- Sessions with no person in them (School Box computers, the public admission form) are held to their own rules, as before, and so is
-- someone using a private code, such as an invite, who doesn't belong yet.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

-- These two may not read students: the rule on students uses them.
CREATE FUNCTION tenant_staff_or_system() RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR tenant_user() IS NULL OR credential_hash() IS NOT NULL OR tenant_has_role(ARRAY['owner', 'admin', 'teacher'])
$$;
CREATE FUNCTION is_guardian_here() RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM guardians g WHERE g.school_id = tenant_school() AND g.user_id = tenant_user() AND g.status = 'active')
$$;
CREATE FUNCTION tenant_belongs() RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_staff_or_system() OR is_guardian_here() OR EXISTS (SELECT 1 FROM students s WHERE s.school_id = tenant_school() AND s.user_id = tenant_user())
$$;

CREATE POLICY guardians_belong ON guardians AS RESTRICTIVE FOR SELECT USING (user_id = tenant_user() OR (SELECT tenant_staff_or_system()));
CREATE POLICY notifications_belong ON notifications AS RESTRICTIVE FOR SELECT USING (user_id = tenant_user() OR (SELECT tenant_staff_or_system()));
-- A guardian lists their own children before any school is named.
CREATE POLICY guardian_links_belong ON guardian_links AS RESTRICTIVE FOR SELECT USING ((SELECT tenant_staff_or_system())
  OR EXISTS (SELECT 1 FROM guardians g WHERE g.id = guardian_links.guardian_id AND g.user_id = tenant_user()));
-- Families read these for their own child only.
CREATE POLICY exam_results_belong ON exam_results AS RESTRICTIVE FOR SELECT USING ((SELECT tenant_staff_or_system()) OR is_linked_student(student_id));
CREATE POLICY report_comments_belong ON report_comments AS RESTRICTIVE FOR SELECT USING ((SELECT tenant_staff_or_system()) OR is_linked_student(student_id));
CREATE POLICY students_belong ON students AS RESTRICTIVE FOR SELECT USING ((SELECT tenant_staff_or_system() OR is_guardian_here()) OR user_id = tenant_user());

DO $$
DECLARE t text;
BEGIN
  -- Needed by families too: names, terms, published results and the like.
  FOREACH t IN ARRAY ARRAY['academic_sessions', 'academic_settings', 'announcements', 'approval_stages', 'assessment_components', 'attendance_registers', 'campuses', 'class_subjects', 'classes', 'course_offerings',
    'courses', 'departments', 'enrolments', 'fee_items', 'grading_bands', 'programme_courses', 'programmes', 'registration_windows', 'result_locks', 'rooms', 'scores', 'subjects', 'terms', 'timetable_periods'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR SELECT USING ((SELECT tenant_belongs()))', t || '_belong', t);
  END LOOP;
  -- Never needed by families.
  FOREACH t IN ARRAY ARRAY['device_credentials', 'guardian_access_log', 'guardian_invites', 'school_devices', 'school_invites', 'sync_batches', 'sync_conflicts'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR SELECT USING ((SELECT tenant_staff_or_system()))', t || '_belong', t);
  END LOOP;
  -- Rows an outsider could have added.
  FOREACH t IN ARRAY ARRAY['exam_results', 'finance_requests', 'result_decisions', 'sync_batches', 'sync_conflicts'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR INSERT WITH CHECK ((SELECT tenant_staff_or_system()))', t || '_belong_insert', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['audit_log', 'guardian_access_log', 'notifications'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR INSERT WITH CHECK (school_id IS NULL OR (SELECT tenant_belongs()))', t || '_belong_insert', t);
  END LOOP;
  -- Only someone who manages exams adds or revokes a School Box. The box itself, using its own code, has no person in its session.
  FOREACH t IN ARRAY ARRAY['school_devices', 'device_credentials'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR INSERT WITH CHECK (tenant_user() IS NULL OR (SELECT tenant_can(''exams.manage'')))', t || '_belong_insert', t);
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR UPDATE USING (tenant_user() IS NULL OR (SELECT tenant_can(''exams.manage'')))', t || '_belong_update', t);
  END LOOP;
END $$;

-- The same rules as before, asked in a cheaper order: once "is this a member of staff with the right?", and only then, row by row,
-- "is this their own child?". With 2,000 students, reading a term's payments went from 0.7 s to 0.02 s (scripts/load-check.mjs).
ALTER POLICY invoices_read ON invoices USING ((SELECT tenant_wide('finance.view', 'finance.report', 'finance.approve')) OR campus_id = ANY ((SELECT tenant_scope('finance.view', 'finance.report', 'finance.approve'))::text[]) OR is_linked_student(student_id));
ALTER POLICY fee_payments_read ON fee_payments USING ((SELECT tenant_wide('finance.view', 'finance.report', 'finance.approve'))
  OR EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.campus_id = ANY ((SELECT tenant_scope('finance.view', 'finance.report', 'finance.approve'))::text[])) OR is_linked_student(student_id));
ALTER POLICY marks_read ON attendance_marks USING ((SELECT tenant_platform() OR tenant_has_role(ARRAY['owner', 'admin', 'teacher'])) OR is_linked_student(student_id));
ALTER POLICY movements_read ON student_movements USING ((SELECT tenant_platform() OR tenant_has_role(ARRAY['owner', 'admin', 'teacher'])) OR is_linked_student(student_id));
ALTER POLICY resources_read ON learning_resources USING ((SELECT tenant_platform() OR tenant_has_role(ARRAY['owner', 'admin', 'teacher'])) OR may_see_class(class_id));
ALTER POLICY lessons_read ON timetable_lessons USING (((SELECT tenant_platform() OR tenant_has_role(ARRAY['owner', 'admin', 'teacher'])) OR may_see_class(class_id))
  AND EXISTS (SELECT 1 FROM timetables t WHERE t.id = timetable_id));
ALTER POLICY jamb_candidates_read ON jamb_candidates USING (school_id = tenant_school() AND ((SELECT tenant_wide('jamb.manage', 'results.view')) OR is_linked_student(student_id) OR jamb_sees(student_id)));
ALTER POLICY jamb_attempts_read ON jamb_attempts USING (school_id = tenant_school() AND ((SELECT tenant_wide('jamb.manage', 'results.view')) OR is_linked_student(student_id) OR jamb_sees(student_id)));

INSERT INTO schema_migrations(version) VALUES (23);
COMMIT;
