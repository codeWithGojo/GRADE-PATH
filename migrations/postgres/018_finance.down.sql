-- Undoes 018. Budgets, vendors, categories, other income and requests are deleted, so back up first. Discounts already given stay on
-- their invoices, and reversed payments stay reversed. Refunds are forgotten: those payments count in full again.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

DROP TRIGGER invoice_lines_add_up ON invoice_lines;
DROP TRIGGER invoices_add_up ON invoices;
DROP TRIGGER invoice_lines_guard ON invoice_lines;
DROP FUNCTION invoice_adds_up();
DROP FUNCTION guard_invoice_line();
CREATE OR REPLACE FUNCTION fee_payment_reversal() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'recorded_by', 'reversed_by', 'reconciled_by') THEN RETURN NEW; END IF;
  IF OLD.reversed_at IS NOT NULL THEN RAISE EXCEPTION 'a reversed payment cannot change' USING ERRCODE = '23514', CONSTRAINT = 'fee_payments_reversed'; END IF;
  IF NEW.reversed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.id = NEW.invoice_id AND i.campus_id = ANY (tenant_scope('finance.reverse'))) THEN
    RAISE EXCEPTION 'permission denied: reversing a payment' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
ALTER POLICY invoices_role_update ON invoices USING (campus_id = ANY ((SELECT tenant_scope('finance.invoice', 'finance.record'))::text[]));
ALTER POLICY invoices_read ON invoices USING (campus_id = ANY ((SELECT tenant_scope('finance.view', 'finance.report'))::text[]) OR is_linked_student(student_id));
ALTER POLICY fee_payments_read ON fee_payments USING (is_linked_student(student_id)
  OR EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.campus_id = ANY ((SELECT tenant_scope('finance.view', 'finance.report'))::text[])));
ALTER POLICY fee_payments_role_update ON fee_payments
  USING (EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.campus_id = ANY ((SELECT tenant_scope('finance.record', 'finance.reverse'))::text[])))
  WITH CHECK (EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.campus_id = ANY ((SELECT tenant_scope('finance.record', 'finance.reverse'))::text[])));
REVOKE UPDATE (total_kobo) ON invoices FROM gradepath_app;
DROP INDEX invoice_lines_request;
ALTER TABLE invoice_lines DROP CONSTRAINT invoice_lines_request_fkey, DROP COLUMN request_id;
DROP TABLE budget_lines, budgets, finance_requests, other_income, vendors, finance_categories CASCADE;
DROP FUNCTION payment_kept(text, bigint);
DROP FUNCTION guard_finance_request();
DROP FUNCTION guard_finance_decision();
DROP FUNCTION apply_finance_request();
DROP FUNCTION IF EXISTS check_finance_request;

DELETE FROM school_counters WHERE name = 'finance_request';
ALTER TABLE school_counters DROP CONSTRAINT school_counters_name_check, ADD CONSTRAINT school_counters_name_check CHECK (name IN ('invoice', 'receipt', 'admission'));
DELETE FROM role_permissions WHERE permission IN ('finance.expense', 'finance.approve', 'finance.budget');
DELETE FROM permissions WHERE key IN ('finance.expense', 'finance.approve', 'finance.budget');
UPDATE permissions SET label = 'Reverse payments' WHERE key = 'finance.reverse';
UPDATE permissions SET label = 'Set fees and create or cancel invoices' WHERE key = 'finance.invoice';
UPDATE permissions SET label = 'Record and reconcile payments' WHERE key = 'finance.record';
UPDATE roles SET description = 'All school money: fees, invoices, payments, reversals and reports.' WHERE id = 'bursar';
UPDATE roles SET description = 'Records and reconciles payments and sees reports. Can''t change fees or reverse payments.' WHERE id = 'accountant';
DELETE FROM schema_migrations WHERE version = 18;
COMMIT;
