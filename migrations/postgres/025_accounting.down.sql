-- Undoes 025. The books, journals and closed periods are deleted, so back up first. Invoices, payments, expenses and payroll are untouched.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

ALTER POLICY payroll_runs_read ON payroll_runs USING (school_id = tenant_school() AND (SELECT salary_can('salary.view', 'salary.manage', 'salary.approve')));
ALTER POLICY payslips_read ON payslips USING (school_id = tenant_school() AND ((SELECT salary_can('salary.view', 'salary.manage', 'salary.approve'))
  OR (user_id = tenant_user() AND paid_on IS NOT NULL AND tenant_module('payroll') AND tenant_has_role(ARRAY['owner', 'admin', 'teacher']))));
DROP TRIGGER invoices_ledger ON invoices;
DROP TRIGGER invoices_ledger_void ON invoices;
DROP TRIGGER fee_payments_ledger ON fee_payments;
DROP TRIGGER fee_payments_ledger_reverse ON fee_payments;
DROP TRIGGER other_income_ledger ON other_income;
DROP TRIGGER other_income_ledger_reverse ON other_income;
DROP TRIGGER finance_requests_ledger ON finance_requests;
DROP TRIGGER payroll_runs_ledger ON payroll_runs;
DROP FUNCTION ledger_follow();
DROP FUNCTION ledger_checks();
DROP FUNCTION ledger_open(date, bigint, bigint, bigint);
DROP FUNCTION ledger_close(date, bigint);
DROP FUNCTION ledger_write(ledger_books, ledger_events[]);
DROP FUNCTION ledger_fill_accounts(text);
DROP FUNCTION ledger_free_code(text, integer);
DROP FUNCTION check_ledger_journal(ledger_journals);
DROP VIEW ledger_events;
DROP TABLE ledger_journals, ledger_carried, ledger_lines, ledger_entries, ledger_accounts, ledger_books;
DROP FUNCTION guard_ledger_journal();
DROP FUNCTION guard_ledger_entry();
DROP FUNCTION ledger_balances();
DROP FUNCTION ledger_lock(text, boolean);
DROP FUNCTION ledger_day(bigint);
DROP FUNCTION ledger_writing();
DROP FUNCTION ledger_can(text[]);

DELETE FROM school_counters WHERE name = 'journal';
ALTER TABLE school_counters DROP CONSTRAINT school_counters_name_check, ADD CONSTRAINT school_counters_name_check CHECK (name IN ('invoice', 'receipt', 'admission', 'finance_request'));
DELETE FROM role_assignments WHERE role_id = 'bookkeeper';
UPDATE school_invites SET role_id = NULL WHERE role_id = 'bookkeeper';
DELETE FROM role_permissions WHERE role_id = 'bookkeeper' OR permission IN ('ledger.view', 'ledger.post', 'ledger.approve');
DELETE FROM roles WHERE id = 'bookkeeper';
DELETE FROM permissions WHERE key IN ('ledger.view', 'ledger.post', 'ledger.approve');
DELETE FROM school_modules WHERE module = 'accounting';
DELETE FROM school_entitlements WHERE module = 'accounting';
UPDATE billing_plans SET modules_off = array_remove(modules_off, 'accounting') WHERE 'accounting' = ANY (modules_off);
ALTER TABLE school_modules DROP CONSTRAINT school_modules_module_check, ADD CONSTRAINT school_modules_module_check
  CHECK (module IN ('admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes', 'hr', 'payroll'));
ALTER TABLE school_entitlements DROP CONSTRAINT school_entitlements_module_check, ADD CONSTRAINT school_entitlements_module_check
  CHECK (module IN ('admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes', 'hr', 'payroll'));
ALTER TABLE billing_plans DROP CONSTRAINT billing_plans_modules_off_check, ADD CONSTRAINT billing_plans_modules_off_check
  CHECK (modules_off <@ ARRAY['admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes', 'hr', 'payroll']);
CREATE OR REPLACE FUNCTION tenant_modules_off() RETURNS text[] LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT coalesce(array_agg(m ORDER BY m), '{}') FROM unnest(ARRAY['admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes', 'hr', 'payroll']) m WHERE NOT tenant_module(m)
$$;
DELETE FROM schema_migrations WHERE version = 25;
COMMIT;
