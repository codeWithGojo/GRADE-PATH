-- School finance: money that leaves, or a bill that shrinks, needs two people. One asks, another approves, and the database does
-- the rest: reversals, refunds, discounts, scholarships and expenses. Also other income, vendors, categories and budgets.
-- Reversing a payment used to take one person (audit finding 3); from here it is a request like the others.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

INSERT INTO permissions(key, module, area, label, sensitive, position) VALUES
  ('finance.expense', 'finance', 'Finance', 'Ask for expenses, record them as paid and keep vendors', true, 65),
  ('finance.approve', 'finance', 'Finance', 'Approve what other people ask for: expenses, refunds, reversals, discounts and scholarships', true, 66),
  ('finance.budget', 'finance', 'Finance', 'Set income and expense categories and budgets', true, 67);
UPDATE permissions SET label = 'Ask to reverse payments and give refunds' WHERE key = 'finance.reverse';
UPDATE permissions SET label = 'Set fees, create or cancel invoices, and ask for discounts and scholarships' WHERE key = 'finance.invoice';
UPDATE permissions SET label = 'Record and reconcile payments and other income' WHERE key = 'finance.record';
INSERT INTO role_permissions(role_id, permission) VALUES ('owner', 'finance.expense'), ('owner', 'finance.approve'), ('owner', 'finance.budget'),
  ('bursar', 'finance.expense'), ('bursar', 'finance.approve'), ('bursar', 'finance.budget'), ('accountant', 'finance.expense');
UPDATE roles SET description = 'All school money: fees, payments, expenses, budgets and reports. Can''t approve their own requests.' WHERE id = 'bursar';
UPDATE roles SET description = 'Records payments, asks for expenses and sees reports. Can''t change fees, reverse payments or approve.' WHERE id = 'accountant';

ALTER TABLE school_counters DROP CONSTRAINT school_counters_name_check, ADD CONSTRAINT school_counters_name_check CHECK (name IN ('invoice', 'receipt', 'admission', 'finance_request'));
CREATE TABLE finance_categories (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  kind text NOT NULL CHECK (kind IN ('income', 'expense')),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at bigint NOT NULL,
  UNIQUE (school_id, id),
  UNIQUE (school_id, id, kind)
);
CREATE UNIQUE INDEX finance_categories_name ON finance_categories(school_id, kind, lower(name)) WHERE status = 'active';
CREATE TABLE vendors (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 20),
  email text NOT NULL DEFAULT '' CHECK (length(email) <= 180),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at bigint NOT NULL,
  UNIQUE (school_id, id)
);
CREATE UNIQUE INDEX vendors_name ON vendors(school_id, lower(name)) WHERE status = 'active';
-- Money received that isn't school fees. A wrong entry is reversed, never edited.
CREATE TABLE other_income (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  campus_id text NOT NULL,
  category_id text NOT NULL,
  kind text NOT NULL DEFAULT 'income' CHECK (kind = 'income'),
  receipt_number text NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
  amount_kobo bigint NOT NULL CHECK (amount_kobo BETWEEN 100 AND 100000000000),
  method text NOT NULL CHECK (method IN ('cash', 'transfer', 'pos', 'cheque', 'other')),
  reference text NOT NULL DEFAULT '' CHECK (length(reference) <= 80),
  received_on date NOT NULL,
  request_key text NOT NULL CHECK (length(request_key) BETWEEN 8 AND 80),
  recorded_by text REFERENCES users(id) ON DELETE SET NULL,
  recorded_at bigint NOT NULL,
  reversed_at bigint,
  UNIQUE (school_id, id),
  UNIQUE (school_id, receipt_number),
  UNIQUE (school_id, request_key),
  FOREIGN KEY (school_id, campus_id) REFERENCES campuses(school_id, id),
  FOREIGN KEY (school_id, category_id, kind) REFERENCES finance_categories(school_id, id, kind)
);
CREATE INDEX other_income_day ON other_income(school_id, received_on);
CREATE INDEX other_income_category ON other_income(school_id, category_id);
CREATE TABLE finance_requests (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  campus_id text NOT NULL,
  number text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('reversal', 'refund', 'discount', 'scholarship', 'expense')),
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 80),
  reason text NOT NULL DEFAULT '' CHECK (length(reason) <= 400),
  amount_kobo bigint CHECK (amount_kobo BETWEEN 100 AND 100000000000),
  percent integer CHECK (percent BETWEEN 1 AND 100),
  payment_id text,
  income_id text,
  expense_id text,
  invoice_id text,
  student_id text,
  category_id text,
  category_kind text CHECK (category_kind = 'expense'),
  vendor_id text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  requested_by text REFERENCES users(id) ON DELETE SET NULL,
  requested_at bigint NOT NULL,
  decided_by text REFERENCES users(id) ON DELETE SET NULL,
  decided_at bigint,
  decision_note text NOT NULL DEFAULT '' CHECK (length(decision_note) <= 400),
  paid_on date,                 -- refunds and expenses: when the money left
  method text NOT NULL DEFAULT '' CHECK (method IN ('', 'cash', 'transfer', 'pos', 'cheque', 'other')),
  reference text NOT NULL DEFAULT '' CHECK (length(reference) <= 80),
  paid_by text REFERENCES users(id) ON DELETE SET NULL,
  paid_at bigint,
  reversed_at bigint,           -- an expense that was paid by mistake
  ended_at bigint,              -- a scholarship that no longer applies to new invoices
  ended_by text REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (school_id, id),
  UNIQUE (school_id, number),
  FOREIGN KEY (school_id, campus_id) REFERENCES campuses(school_id, id),
  FOREIGN KEY (school_id, income_id) REFERENCES other_income(school_id, id),
  FOREIGN KEY (school_id, expense_id) REFERENCES finance_requests(school_id, id),
  FOREIGN KEY (school_id, invoice_id) REFERENCES invoices(school_id, id),
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id),
  FOREIGN KEY (school_id, category_id, category_kind) REFERENCES finance_categories(school_id, id, kind),
  FOREIGN KEY (school_id, vendor_id) REFERENCES vendors(school_id, id),
  FOREIGN KEY (payment_id) REFERENCES fee_payments(id),
  CONSTRAINT finance_requests_shape CHECK (CASE kind
    WHEN 'reversal' THEN num_nonnulls(payment_id, income_id, expense_id) = 1 AND amount_kobo IS NOT NULL AND num_nonnulls(percent, category_id, vendor_id) = 0
    WHEN 'refund' THEN payment_id IS NOT NULL AND amount_kobo IS NOT NULL AND paid_on IS NOT NULL AND method <> '' AND num_nonnulls(percent, income_id, expense_id, category_id, vendor_id) = 0
    WHEN 'discount' THEN invoice_id IS NOT NULL AND amount_kobo IS NOT NULL AND num_nonnulls(percent, payment_id, income_id, expense_id, category_id, vendor_id) = 0
    WHEN 'scholarship' THEN student_id IS NOT NULL AND num_nonnulls(percent, amount_kobo) = 1 AND num_nonnulls(payment_id, income_id, expense_id, invoice_id, category_id, vendor_id) = 0
    ELSE category_id IS NOT NULL AND category_kind = 'expense' AND amount_kobo IS NOT NULL AND num_nonnulls(percent, payment_id, income_id, expense_id, invoice_id, student_id) = 0 END),
  CONSTRAINT finance_requests_reason CHECK (kind = 'expense' OR length(reason) >= 3),
  CONSTRAINT finance_requests_two_people CHECK (decided_by IS NULL OR status = 'cancelled' OR decided_by <> requested_by)
);
CREATE INDEX finance_requests_list ON finance_requests(school_id, status, requested_at DESC);
CREATE INDEX finance_requests_paid ON finance_requests(school_id, paid_on) WHERE status = 'approved';
CREATE INDEX finance_requests_payment ON finance_requests(payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX finance_requests_invoice ON finance_requests(school_id, invoice_id) WHERE invoice_id IS NOT NULL;
CREATE INDEX finance_requests_student ON finance_requests(school_id, student_id) WHERE student_id IS NOT NULL;
CREATE INDEX finance_requests_category ON finance_requests(school_id, category_id) WHERE category_id IS NOT NULL;
-- The same payment, income or expense can't have two reversals waiting or done.
CREATE UNIQUE INDEX finance_requests_one_reversal ON finance_requests(coalesce(payment_id, income_id, expense_id)) WHERE kind = 'reversal' AND status IN ('pending', 'approved');
CREATE TABLE budgets (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, id),
  CONSTRAINT budgets_dates CHECK (ends_on > starts_on AND ends_on <= starts_on + 800)
);
CREATE UNIQUE INDEX budgets_name ON budgets(school_id, lower(name)) WHERE status = 'active';
CREATE TABLE budget_lines (
  school_id text NOT NULL,
  budget_id text NOT NULL,
  category_id text NOT NULL,
  amount_kobo bigint NOT NULL CHECK (amount_kobo BETWEEN 100 AND 10000000000000),
  PRIMARY KEY (budget_id, category_id),
  FOREIGN KEY (school_id, budget_id) REFERENCES budgets(school_id, id),
  FOREIGN KEY (school_id, category_id) REFERENCES finance_categories(school_id, id)
);
-- A line that lowers a bill always names the approved request behind it.
ALTER TABLE invoice_lines ADD COLUMN request_id text, ADD CONSTRAINT invoice_lines_request_fkey FOREIGN KEY (school_id, request_id) REFERENCES finance_requests(school_id, id);
CREATE UNIQUE INDEX invoice_lines_request ON invoice_lines(invoice_id, request_id) WHERE request_id IS NOT NULL;

-- What the school still holds of a payment, after approved refunds.
CREATE FUNCTION payment_kept(pid text, amount bigint) RETURNS bigint LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT amount - coalesce((SELECT sum(r.amount_kobo) FROM finance_requests r WHERE r.payment_id = pid AND r.kind = 'refund' AND r.status = 'approved'), 0)::bigint
$$;

-- ---------- who may do what ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['finance_categories', 'vendors', 'other_income', 'finance_requests', 'budgets', 'budget_lines'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
REVOKE DELETE ON finance_categories, vendors, other_income, finance_requests, budgets FROM gradepath_app;
REVOKE UPDATE ON other_income, finance_requests FROM gradepath_app;
GRANT UPDATE (reversed_at) ON other_income TO gradepath_app;
GRANT UPDATE (status, decided_by, decided_at, decision_note, paid_on, method, reference, paid_by, paid_at, reversed_at, ended_at, ended_by) ON finance_requests TO gradepath_app;
GRANT UPDATE (total_kobo) ON invoices TO gradepath_app;

CREATE POLICY finance_categories_read ON finance_categories FOR SELECT USING (tenant_platform() OR (school_id = tenant_school() AND (SELECT tenant_can('finance.view', 'finance.record', 'finance.report', 'finance.expense', 'finance.approve', 'finance.budget'))));
CREATE POLICY finance_categories_insert ON finance_categories FOR INSERT WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('finance.budget')));
CREATE POLICY finance_categories_update ON finance_categories FOR UPDATE USING (school_id = tenant_school() AND (SELECT tenant_wide('finance.budget'))) WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('finance.budget')));
CREATE POLICY vendors_read ON vendors FOR SELECT USING (tenant_platform() OR (school_id = tenant_school() AND (SELECT tenant_can('finance.expense', 'finance.approve', 'finance.report'))));
CREATE POLICY vendors_insert ON vendors FOR INSERT WITH CHECK (school_id = tenant_school() AND (SELECT tenant_can('finance.expense')));
CREATE POLICY vendors_update ON vendors FOR UPDATE USING (school_id = tenant_school() AND (SELECT tenant_can('finance.expense'))) WITH CHECK (school_id = tenant_school() AND (SELECT tenant_can('finance.expense')));
CREATE POLICY other_income_read ON other_income FOR SELECT USING (tenant_platform() OR (school_id = tenant_school() AND campus_id = ANY ((SELECT tenant_scope('finance.view', 'finance.report', 'finance.approve'))::text[])));
CREATE POLICY other_income_insert ON other_income FOR INSERT WITH CHECK (school_id = tenant_school() AND recorded_by = tenant_user() AND reversed_at IS NULL AND campus_id = ANY ((SELECT tenant_scope('finance.record'))::text[]));
CREATE POLICY other_income_update ON other_income FOR UPDATE USING (tenant_platform()) WITH CHECK (tenant_platform());
-- Families see a refund of their own payment, because it changes the balance they see.
CREATE POLICY finance_requests_read ON finance_requests FOR SELECT USING (tenant_platform() OR (school_id = tenant_school() AND (
  campus_id = ANY ((SELECT tenant_scope('finance.view', 'finance.report', 'finance.approve'))::text[]) OR requested_by = tenant_user()
  OR (kind = 'refund' AND status = 'approved' AND is_linked_student(student_id)))));
CREATE POLICY finance_requests_insert ON finance_requests FOR INSERT WITH CHECK (school_id = tenant_school() AND requested_by = tenant_user());
CREATE POLICY finance_requests_update ON finance_requests FOR UPDATE USING (tenant_platform() OR school_id = tenant_school()) WITH CHECK (tenant_platform() OR school_id = tenant_school());
CREATE POLICY budgets_read ON budgets FOR SELECT USING (tenant_platform() OR (school_id = tenant_school() AND (SELECT tenant_wide('finance.budget', 'finance.report'))));
CREATE POLICY budgets_insert ON budgets FOR INSERT WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('finance.budget')));
CREATE POLICY budgets_update ON budgets FOR UPDATE USING (school_id = tenant_school() AND (SELECT tenant_wide('finance.budget'))) WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('finance.budget')));
CREATE POLICY budget_lines_read ON budget_lines FOR SELECT USING (tenant_platform() OR (school_id = tenant_school() AND (SELECT tenant_wide('finance.budget', 'finance.report'))));
CREATE POLICY budget_lines_insert ON budget_lines FOR INSERT WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('finance.budget')));
CREATE POLICY budget_lines_update ON budget_lines FOR UPDATE USING (school_id = tenant_school() AND (SELECT tenant_wide('finance.budget'))) WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('finance.budget')));
CREATE POLICY budget_lines_delete ON budget_lines FOR DELETE USING (school_id = tenant_school() AND (SELECT tenant_wide('finance.budget')));

-- Whoever approves sees the bill and the payment. Applying an approved request is done by the triggers below, whoever approved it.
ALTER POLICY invoices_read ON invoices USING (tenant_platform() OR campus_id = ANY ((SELECT tenant_scope('finance.view', 'finance.report', 'finance.approve'))::text[]) OR is_linked_student(student_id));
ALTER POLICY invoices_role_update ON invoices USING (tenant_platform() OR campus_id = ANY ((SELECT tenant_scope('finance.invoice', 'finance.record'))::text[]));
ALTER POLICY fee_payments_read ON fee_payments USING (tenant_platform() OR is_linked_student(student_id)
  OR EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.campus_id = ANY ((SELECT tenant_scope('finance.view', 'finance.report', 'finance.approve'))::text[])));
ALTER POLICY fee_payments_role_update ON fee_payments
  USING (tenant_platform() OR EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.campus_id = ANY ((SELECT tenant_scope('finance.record'))::text[])))
  WITH CHECK (tenant_platform() OR EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.campus_id = ANY ((SELECT tenant_scope('finance.record'))::text[])));

-- ---------- asking ----------
-- What a request needs to be true, both when it is made and when it is approved. Runs with app.platform on, after the permission check.
CREATE FUNCTION check_finance_request(r finance_requests) RETURNS void LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE p fee_payments; i invoices; returned bigint;
BEGIN
  IF r.payment_id IS NOT NULL THEN
    SELECT * INTO p FROM fee_payments WHERE id = r.payment_id AND school_id = r.school_id FOR UPDATE;
    IF NOT FOUND OR p.reversed_at IS NOT NULL THEN RAISE EXCEPTION 'this payment was reversed' USING ERRCODE = '23514', CONSTRAINT = 'finance_already_reversed'; END IF;
    SELECT coalesce(sum(o.amount_kobo), 0) INTO returned FROM finance_requests o WHERE o.payment_id = r.payment_id AND o.kind = 'refund' AND o.status IN ('pending', 'approved') AND o.id <> r.id;
    IF r.kind = 'reversal' AND returned > 0 THEN RAISE EXCEPTION 'this payment has a refund' USING ERRCODE = '23514', CONSTRAINT = 'finance_has_refund'; END IF;
    IF r.kind = 'refund' AND returned + r.amount_kobo > p.amount_kobo THEN RAISE EXCEPTION 'more than was paid' USING ERRCODE = '23514', CONSTRAINT = 'finance_refund_too_big'; END IF;
    IF r.kind = 'refund' AND EXISTS (SELECT 1 FROM finance_requests o WHERE o.payment_id = r.payment_id AND o.kind = 'reversal' AND o.status IN ('pending', 'approved')) THEN
      RAISE EXCEPTION 'this payment is being reversed' USING ERRCODE = '23514', CONSTRAINT = 'finance_already_reversed';
    END IF;
  ELSIF r.income_id IS NOT NULL THEN
    PERFORM 1 FROM other_income o WHERE o.id = r.income_id AND o.reversed_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'this income was reversed' USING ERRCODE = '23514', CONSTRAINT = 'finance_already_reversed'; END IF;
  ELSIF r.expense_id IS NOT NULL THEN
    PERFORM 1 FROM finance_requests o WHERE o.id = r.expense_id AND o.kind = 'expense' AND o.paid_at IS NOT NULL AND o.reversed_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'this expense was reversed or not paid' USING ERRCODE = '23514', CONSTRAINT = 'finance_already_reversed'; END IF;
  ELSIF r.kind = 'discount' THEN
    SELECT * INTO i FROM invoices WHERE id = r.invoice_id AND school_id = r.school_id FOR UPDATE;
    IF NOT FOUND OR i.status <> 'open' THEN RAISE EXCEPTION 'this invoice was cancelled' USING ERRCODE = '23514', CONSTRAINT = 'finance_invoice_cancelled'; END IF;
    IF r.amount_kobo > i.total_kobo THEN RAISE EXCEPTION 'more than the bill' USING ERRCODE = '23514', CONSTRAINT = 'finance_discount_too_big'; END IF;
  END IF;
END $$;
CREATE FUNCTION guard_finance_request() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); place text; worth bigint; who text; bill text;
BEGIN
  -- Where it belongs, whose it is and how much comes from the record it is about, never from the person asking.
  PERFORM set_config('app.platform', 'on', true);
  IF NEW.payment_id IS NOT NULL THEN
    SELECT i.campus_id, p.amount_kobo, p.student_id, p.invoice_id INTO place, worth, who, bill FROM fee_payments p JOIN invoices i ON i.id = p.invoice_id WHERE p.id = NEW.payment_id AND p.school_id = NEW.school_id;
    NEW.student_id := who; NEW.invoice_id := bill;
  ELSIF NEW.income_id IS NOT NULL THEN SELECT o.campus_id, o.amount_kobo INTO place, worth FROM other_income o WHERE o.id = NEW.income_id AND o.school_id = NEW.school_id;
  ELSIF NEW.expense_id IS NOT NULL THEN SELECT o.campus_id, o.amount_kobo INTO place, worth FROM finance_requests o WHERE o.id = NEW.expense_id AND o.school_id = NEW.school_id;
  ELSIF NEW.kind = 'discount' THEN SELECT i.campus_id, i.student_id INTO place, who FROM invoices i WHERE i.id = NEW.invoice_id AND i.school_id = NEW.school_id; NEW.student_id := who;
  ELSIF NEW.kind = 'scholarship' THEN SELECT s.campus_id INTO place FROM students s WHERE s.id = NEW.student_id AND s.school_id = NEW.school_id;
  ELSE place := NEW.campus_id; END IF;
  IF NEW.kind = 'reversal' THEN NEW.amount_kobo := worth; END IF;
  PERFORM set_config('app.platform', was, true);
  NEW.campus_id := place;
  IF place IS NULL OR NOT place = ANY (tenant_scope(CASE NEW.kind WHEN 'expense' THEN 'finance.expense' WHEN 'discount' THEN 'finance.invoice' WHEN 'scholarship' THEN 'finance.invoice' ELSE 'finance.reverse' END)) THEN
    RAISE EXCEPTION 'permission denied: asking for this' USING ERRCODE = '42501';
  END IF;
  NEW.status := 'pending'; NEW.decided_by := NULL; NEW.decided_at := NULL; NEW.decision_note := ''; NEW.paid_by := NULL; NEW.paid_at := NULL; NEW.reversed_at := NULL; NEW.ended_at := NULL; NEW.ended_by := NULL;
  IF NEW.kind <> 'refund' THEN NEW.paid_on := NULL; NEW.method := ''; NEW.reference := ''; END IF;
  PERFORM set_config('app.platform', 'on', true);
  PERFORM check_finance_request(NEW);
  PERFORM set_config('app.platform', was, true);
  RETURN NEW;
END $$;
CREATE TRIGGER finance_requests_guard BEFORE INSERT ON finance_requests FOR EACH ROW EXECUTE FUNCTION guard_finance_request();

-- ---------- deciding ----------
CREATE FUNCTION guard_finance_decision() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE me text := tenant_user(); was text := coalesce(current_setting('app.platform', true), ''); changed jsonb;
BEGIN
  IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'requested_by', 'decided_by', 'paid_by', 'ended_by') THEN RETURN NEW; END IF;
  SELECT coalesce(jsonb_object_agg(n.key, n.value), '{}') INTO changed FROM jsonb_each(to_jsonb(NEW)) n WHERE n.value IS DISTINCT FROM to_jsonb(OLD) -> n.key;
  IF OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected') AND changed - ARRAY['status', 'decided_by', 'decided_at', 'decision_note'] = '{}' THEN
    IF NOT OLD.campus_id = ANY (tenant_scope('finance.approve')) THEN RAISE EXCEPTION 'permission denied: approving' USING ERRCODE = '42501'; END IF;
    IF OLD.requested_by = me OR NEW.decided_by IS DISTINCT FROM me THEN RAISE EXCEPTION 'nobody approves their own request' USING ERRCODE = '23514', CONSTRAINT = 'finance_requests_two_people'; END IF;
    IF NEW.decided_at IS NULL THEN RAISE EXCEPTION 'when was it decided' USING ERRCODE = '23514'; END IF;
    IF NEW.status = 'approved' THEN
      PERFORM set_config('app.platform', 'on', true);
      PERFORM check_finance_request(NEW);
      PERFORM set_config('app.platform', was, true);
    END IF;
  ELSIF OLD.status = 'pending' AND NEW.status = 'cancelled' AND OLD.requested_by = me AND changed - ARRAY['status', 'decided_at'] = '{}' THEN NULL;
  ELSIF OLD.status = 'approved' AND OLD.kind = 'expense' AND OLD.paid_at IS NULL AND NEW.paid_at IS NOT NULL AND NEW.paid_on IS NOT NULL AND NEW.method <> '' AND NEW.paid_by = me
    AND changed - ARRAY['paid_on', 'method', 'reference', 'paid_by', 'paid_at'] = '{}' THEN
    IF NOT OLD.campus_id = ANY (tenant_scope('finance.expense')) THEN RAISE EXCEPTION 'permission denied: paying expenses' USING ERRCODE = '42501'; END IF;
  ELSIF OLD.status = 'approved' AND OLD.kind = 'scholarship' AND OLD.ended_at IS NULL AND NEW.ended_at IS NOT NULL AND NEW.ended_by = me AND changed - ARRAY['ended_at', 'ended_by'] = '{}' THEN
    IF NOT OLD.campus_id = ANY (tenant_scope('finance.invoice', 'finance.approve')) THEN RAISE EXCEPTION 'permission denied: ending a scholarship' USING ERRCODE = '42501'; END IF;
  ELSIF OLD.kind = 'expense' AND OLD.reversed_at IS NULL AND NEW.reversed_at IS NOT NULL AND changed - ARRAY['reversed_at'] = '{}'
    AND EXISTS (SELECT 1 FROM finance_requests r WHERE r.kind = 'reversal' AND r.status = 'approved' AND r.expense_id = OLD.id) THEN NULL;
  ELSE RAISE EXCEPTION 'this request was already decided' USING ERRCODE = '23514', CONSTRAINT = 'finance_already_decided';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER finance_requests_decision BEFORE UPDATE ON finance_requests FOR EACH ROW EXECUTE FUNCTION guard_finance_decision();
CREATE FUNCTION apply_finance_request() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); done integer := 1;
BEGIN
  PERFORM set_config('app.platform', 'on', true);
  IF NEW.kind = 'reversal' THEN
    IF NEW.payment_id IS NOT NULL THEN
      UPDATE fee_payments SET reversed_at = NEW.decided_at, reversed_by = NEW.decided_by, reverse_reason = left(NEW.reason, 200), reconciled_at = NULL, reconciled_by = NULL WHERE id = NEW.payment_id AND reversed_at IS NULL;
    ELSIF NEW.income_id IS NOT NULL THEN UPDATE other_income SET reversed_at = NEW.decided_at WHERE id = NEW.income_id AND reversed_at IS NULL;
    ELSE UPDATE finance_requests SET reversed_at = NEW.decided_at WHERE id = NEW.expense_id AND reversed_at IS NULL; END IF;
    GET DIAGNOSTICS done = ROW_COUNT;
  ELSIF NEW.kind = 'discount' THEN
    INSERT INTO invoice_lines(id, school_id, invoice_id, name, amount_kobo, request_id) VALUES (gen_random_uuid()::text, NEW.school_id, NEW.invoice_id, NEW.title, -NEW.amount_kobo, NEW.id);
    UPDATE invoices SET total_kobo = total_kobo - NEW.amount_kobo WHERE id = NEW.invoice_id;
    GET DIAGNOSTICS done = ROW_COUNT;
  END IF;
  PERFORM set_config('app.platform', was, true);
  IF done <> 1 THEN RAISE EXCEPTION 'the approved change could not be made' USING ERRCODE = '23514', CONSTRAINT = 'finance_already_reversed'; END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER finance_requests_apply AFTER UPDATE OF status ON finance_requests FOR EACH ROW WHEN (OLD.status = 'pending' AND NEW.status = 'approved') EXECUTE FUNCTION apply_finance_request();

-- ---------- bills and payments only change the way an approved request says ----------
CREATE OR REPLACE FUNCTION fee_payment_reversal() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'recorded_by', 'reversed_by', 'reconciled_by') THEN RETURN NEW; END IF;
  IF OLD.reversed_at IS NOT NULL THEN RAISE EXCEPTION 'a reversed payment cannot change' USING ERRCODE = '23514', CONSTRAINT = 'fee_payments_reversed'; END IF;
  IF NEW.reversed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM finance_requests r WHERE r.payment_id = NEW.id AND r.kind = 'reversal' AND r.status = 'approved') THEN
    RAISE EXCEPTION 'permission denied: a reversal needs an approved request' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION guard_invoice_line() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE r finance_requests; was text := coalesce(current_setting('app.platform', true), ''); fees bigint; ok boolean := false;
BEGIN
  IF NEW.amount_kobo > 0 THEN
    IF NEW.request_id IS NOT NULL THEN RAISE EXCEPTION 'only a reduction names a request' USING ERRCODE = '23514', CONSTRAINT = 'invoice_lines_approved'; END IF;
    RETURN NEW;
  END IF;
  PERFORM set_config('app.platform', 'on', true);
  SELECT q.* INTO r FROM finance_requests q JOIN invoices i ON i.id = NEW.invoice_id AND i.student_id = q.student_id WHERE q.id = NEW.request_id AND q.school_id = NEW.school_id AND q.status = 'approved';
  IF FOUND THEN
    SELECT coalesce(sum(l.amount_kobo), 0) INTO fees FROM invoice_lines l WHERE l.invoice_id = NEW.invoice_id AND l.amount_kobo > 0;
    ok := CASE r.kind WHEN 'discount' THEN r.invoice_id = NEW.invoice_id AND -NEW.amount_kobo = r.amount_kobo
      WHEN 'scholarship' THEN r.ended_at IS NULL AND -NEW.amount_kobo <= coalesce(r.amount_kobo, round(fees * r.percent / 100.0)) ELSE false END;
  END IF;
  PERFORM set_config('app.platform', was, true);
  IF ok IS NOT TRUE THEN RAISE EXCEPTION 'a reduction needs an approved request' USING ERRCODE = '23514', CONSTRAINT = 'invoice_lines_approved'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER invoice_lines_guard BEFORE INSERT ON invoice_lines FOR EACH ROW EXECUTE FUNCTION guard_invoice_line();
-- A bill is the sum of its lines, checked when the work is saved.
CREATE FUNCTION invoice_adds_up() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); bill text := CASE WHEN TG_TABLE_NAME = 'invoices' THEN to_jsonb(NEW) ->> 'id' ELSE to_jsonb(NEW) ->> 'invoice_id' END; same boolean;
BEGIN
  PERFORM set_config('app.platform', 'on', true);
  SELECT i.total_kobo = coalesce((SELECT sum(l.amount_kobo) FROM invoice_lines l WHERE l.invoice_id = i.id), 0) INTO same FROM invoices i WHERE i.id = bill;
  PERFORM set_config('app.platform', was, true);
  IF same IS FALSE THEN RAISE EXCEPTION 'an invoice is the sum of its lines' USING ERRCODE = '23514', CONSTRAINT = 'invoices_add_up'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER invoices_add_up AFTER INSERT OR UPDATE OF total_kobo ON invoices DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION invoice_adds_up();
CREATE CONSTRAINT TRIGGER invoice_lines_add_up AFTER INSERT ON invoice_lines DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION invoice_adds_up();

INSERT INTO schema_migrations(version) VALUES (18);
COMMIT;
