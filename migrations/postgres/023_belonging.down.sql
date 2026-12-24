-- Undoes 023: the server's check stays, the database's goes. No data is touched.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT policyname, tablename FROM pg_policies WHERE schemaname = 'gradepath' AND policyname IN (tablename || '_belong', tablename || '_belong_insert', tablename || '_belong_update') LOOP
    EXECUTE format('DROP POLICY %I ON %I', p.policyname, p.tablename);
  END LOOP;
END $$;
ALTER POLICY invoices_read ON invoices USING (tenant_platform() OR campus_id = ANY ((SELECT tenant_scope('finance.view', 'finance.report', 'finance.approve'))::text[]) OR is_linked_student(student_id));
ALTER POLICY fee_payments_read ON fee_payments USING (tenant_platform() OR is_linked_student(student_id)
  OR EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.campus_id = ANY ((SELECT tenant_scope('finance.view', 'finance.report', 'finance.approve'))::text[])));
ALTER POLICY marks_read ON attendance_marks USING (may_see_student(student_id));
ALTER POLICY movements_read ON student_movements USING (may_see_student(student_id));
ALTER POLICY resources_read ON learning_resources USING (may_see_class(class_id));
ALTER POLICY lessons_read ON timetable_lessons USING (may_see_class(class_id) AND EXISTS (SELECT 1 FROM timetables t WHERE t.id = timetable_id));
ALTER POLICY jamb_candidates_read ON jamb_candidates USING (school_id = tenant_school() AND (is_linked_student(student_id) OR jamb_sees(student_id)));
ALTER POLICY jamb_attempts_read ON jamb_attempts USING (school_id = tenant_school() AND (is_linked_student(student_id) OR jamb_sees(student_id)));
DROP FUNCTION tenant_belongs();
DROP FUNCTION is_guardian_here();
DROP FUNCTION tenant_staff_or_system();
DELETE FROM schema_migrations WHERE version = 23;
COMMIT;
