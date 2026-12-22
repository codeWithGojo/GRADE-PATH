-- Manual, reviewed rollback of 010. THIS DELETES every admission, register, timetable, assignment, upload, calendar entry,
-- fee record and message created since 010. Export them first (docs/DATABASE_BACKUP_AND_RECOVERY.md) and get the owner's
-- written approval. Notices of the newer kinds are removed so the older check constraint can return.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DROP TABLE IF EXISTS guardian_messages, fee_payments, invoice_lines, invoices, fee_items, calendar_events, school_files, learning_resources,
  submissions, assignments, timetable_lessons, timetables, timetable_periods, rooms, staff_attendance, attendance_marks, attendance_registers,
  student_link_codes, student_movements, applications, admission_forms, school_counters CASCADE;
ALTER POLICY students_admin_insert ON students WITH CHECK (tenant_platform() OR tenant_has_role(ARRAY['owner','admin']));
ALTER POLICY students_admin_update ON students USING (tenant_platform() OR tenant_has_role(ARRAY['owner','admin'])) WITH CHECK (tenant_platform() OR tenant_has_role(ARRAY['owner','admin']));
ALTER POLICY enrolments_admin_insert ON enrolments WITH CHECK (tenant_platform() OR tenant_has_role(ARRAY['owner','admin']));
ALTER POLICY enrolments_admin_update ON enrolments USING (tenant_platform() OR tenant_has_role(ARRAY['owner','admin'])) WITH CHECK (tenant_platform() OR tenant_has_role(ARRAY['owner','admin']));
DROP POLICY IF EXISTS students_self ON students;
DROP FUNCTION IF EXISTS is_message_guardian(text, text), is_message_staff(text), may_grade(text), is_own_student(text), may_mark_class(text),
  may_see_class(text), may_see_student(text), is_linked_student(text), tenant_has_duty(text) CASCADE;
DROP TABLE IF EXISTS staff_profiles;
DELETE FROM notifications WHERE kind IN ('assignment', 'fees', 'calendar', 'timetable', 'message', 'billing');
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('results', 'announcement', 'attendance', 'academic'));
DROP INDEX IF EXISTS students_user, sessions_user, classes_form_teacher, class_subjects_teacher_user, report_comments_student, result_locks_class,
  notifications_student, guardian_invites_guardian;
DELETE FROM schema_migrations WHERE version = 10;
COMMIT;
