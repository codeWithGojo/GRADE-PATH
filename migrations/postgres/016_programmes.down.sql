-- Undoes 016. Programmes, courses, registrations, course marks and course results are deleted: export them first.
-- Classes, subjects, scores and report cards are untouched.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);
CREATE OR REPLACE FUNCTION guard_locked_scores() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE row_term text; row_class text;
BEGIN
  IF TG_OP = 'DELETE' THEN row_term := OLD.term_id; row_class := OLD.class_id;
  ELSE row_term := NEW.term_id; row_class := NEW.class_id; END IF;
  IF EXISTS (SELECT 1 FROM result_locks l WHERE l.term_id = row_term AND l.class_id = row_class)
     OR (TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM result_locks l WHERE l.term_id = OLD.term_id AND l.class_id = OLD.class_id)) THEN
    RAISE EXCEPTION 'Results for this class and term are locked' USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE OR REPLACE FUNCTION fee_payment_reversal() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF OLD.reversed_at IS NOT NULL THEN RAISE EXCEPTION 'a reversed payment cannot change' USING ERRCODE = '23514', CONSTRAINT = 'fee_payments_reversed'; END IF;
  IF NEW.reversed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.id = NEW.invoice_id AND i.campus_id = ANY (tenant_scope('finance.reverse'))) THEN
    RAISE EXCEPTION 'permission denied: reversing a payment' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP FUNCTION only_account_gone(jsonb, jsonb, text[]);
DROP TABLE course_results, course_scores, course_registrations, course_offerings, registration_windows, student_programmes, programme_courses, courses, programmes;
DROP FUNCTION guard_course_result(), guard_open_offering(), guard_offering(), may_self_register(text, text), may_view_transcript(text), may_place_on(text, text), may_run_programme(text), offering_covers(text, text[]), lectures(text);
DELETE FROM role_permissions WHERE permission IN ('programmes.manage', 'courses.register');
DELETE FROM permissions WHERE key IN ('programmes.manage', 'courses.register');
DROP FUNCTION tenant_covers(text, text, text), tenant_modules_off();
CREATE OR REPLACE FUNCTION tenant_grants() RETURNS TABLE(permission text, campus_id text, department_id text) LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT g.permission, g.campus_id, g.department_id FROM held_grants() g JOIN permissions k ON k.key = g.permission
  WHERE NOT EXISTS (SELECT 1 FROM school_modules m WHERE m.school_id = tenant_school() AND m.module = k.module AND NOT m.enabled)
$$;
CREATE OR REPLACE FUNCTION tenant_module(wanted text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT NOT EXISTS (SELECT 1 FROM school_modules m WHERE m.school_id = tenant_school() AND m.module = wanted AND NOT m.enabled)
$$;
DELETE FROM school_modules WHERE module = 'programmes';
ALTER TABLE school_modules DROP CONSTRAINT school_modules_module_check;
ALTER TABLE school_modules ADD CONSTRAINT school_modules_module_check
  CHECK (module IN ('admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams'));
DROP FUNCTION term_name(text, integer), is_tertiary(text);
ALTER TABLE grading_bands DROP COLUMN points;
DROP TABLE academic_settings;
DELETE FROM schema_migrations WHERE version = 16;
COMMIT;
