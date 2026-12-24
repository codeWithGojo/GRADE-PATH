-- Undoes 020. Leave, salaries, payroll and payslips are deleted, so back up first.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

DROP TABLE payslips, payroll_runs, staff_salaries, salary_structures, leave_requests, leave_types;
DROP FUNCTION guard_payslip();
DROP FUNCTION guard_payroll_new();
DROP FUNCTION guard_payroll_step();
DROP FUNCTION payroll_paid();
DROP FUNCTION pay_total(jsonb, text);
DROP FUNCTION pay_lines_ok(jsonb);
DROP FUNCTION guard_leave_request();
DROP FUNCTION guard_leave_decision();
DROP FUNCTION weekdays_between(date, date);
DROP FUNCTION salary_can(text[]);
DROP FUNCTION staff_covers(text, text);

DELETE FROM role_assignments WHERE role_id = 'payroll_officer';
DELETE FROM role_permissions WHERE role_id = 'payroll_officer' OR permission IN ('leave.manage', 'workload.view', 'salary.view', 'salary.manage', 'salary.approve');
DELETE FROM roles WHERE id = 'payroll_officer';
DELETE FROM permissions WHERE key IN ('leave.manage', 'workload.view', 'salary.view', 'salary.manage', 'salary.approve');
DELETE FROM school_modules WHERE module IN ('hr', 'payroll');
DELETE FROM school_entitlements WHERE module IN ('hr', 'payroll');
UPDATE billing_plans SET modules_off = array_remove(array_remove(modules_off, 'hr'), 'payroll') WHERE modules_off && ARRAY['hr', 'payroll'];
ALTER TABLE school_modules DROP CONSTRAINT school_modules_module_check, ADD CONSTRAINT school_modules_module_check
  CHECK (module IN ('admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes'));
ALTER TABLE school_entitlements DROP CONSTRAINT school_entitlements_module_check, ADD CONSTRAINT school_entitlements_module_check
  CHECK (module IN ('admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes'));
ALTER TABLE billing_plans DROP CONSTRAINT billing_plans_modules_off_check, ADD CONSTRAINT billing_plans_modules_off_check
  CHECK (modules_off <@ ARRAY['admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes']);
CREATE OR REPLACE FUNCTION tenant_modules_off() RETURNS text[] LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT coalesce(array_agg(m ORDER BY m), '{}') FROM unnest(ARRAY['admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes']) m WHERE NOT tenant_module(m)
$$;
DELETE FROM schema_migrations WHERE version = 20;
COMMIT;
