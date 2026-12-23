-- Undoes 016. Programmes, courses, registrations, course marks and course results are deleted: export them first.
-- Classes, subjects, scores and report cards are untouched.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);
DROP TABLE course_results, course_scores, course_registrations, course_offerings, registration_windows, student_programmes, programme_courses, courses, programmes;
DROP FUNCTION guard_course_result(), guard_open_offering(), guard_offering(), may_self_register(text, text), may_place_on(text, text), may_run_programme(text), offering_covers(text, text[]), lectures(text);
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
