-- Double-entry accounting. An optional module, "accounting", and only once a school opens its books.
--   * Money records stay where they are. Every invoice, payment, refund, discount, expense, other income and paid payroll writes its own
--     balanced entry here, whoever records it. ledger_events is the one description of what each of them means in the books.
--   * An entry never changes and is never deleted. The database refuses one whose debits and credits differ.
--   * An entry made by hand (a journal) needs a second person.
--   * Complete books show the total paid in salaries, so they follow the salary rules: whole school only, never for GradePath's own staff,
--     and no role but the owner and the new bookkeeper has them. One person's pay is never here.
--   * app.ledger is set only inside these functions, the way app.platform is.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

-- ---------- 1. module, permissions, role ----------
ALTER TABLE school_modules DROP CONSTRAINT school_modules_module_check, ADD CONSTRAINT school_modules_module_check
  CHECK (module IN ('admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes', 'hr', 'payroll', 'accounting'));
ALTER TABLE school_entitlements DROP CONSTRAINT school_entitlements_module_check, ADD CONSTRAINT school_entitlements_module_check
  CHECK (module IN ('admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes', 'hr', 'payroll', 'accounting'));
ALTER TABLE billing_plans DROP CONSTRAINT billing_plans_modules_off_check, ADD CONSTRAINT billing_plans_modules_off_check
  CHECK (modules_off <@ ARRAY['admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes', 'hr', 'payroll', 'accounting']);
CREATE OR REPLACE FUNCTION tenant_modules_off() RETURNS text[] LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT coalesce(array_agg(m ORDER BY m), '{}') FROM unnest(ARRAY['admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes', 'hr', 'payroll', 'accounting']) m WHERE NOT tenant_module(m)
$$;
ALTER TABLE school_counters DROP CONSTRAINT school_counters_name_check, ADD CONSTRAINT school_counters_name_check CHECK (name IN ('invoice', 'receipt', 'admission', 'finance_request', 'journal'));
INSERT INTO permissions(key, module, area, label, sensitive, position) VALUES
  ('ledger.view', 'accounting', 'Accounting', 'See the books and financial statements, with the total paid in salaries', true, 83),
  ('ledger.post', 'accounting', 'Accounting', 'Add accounts and ask for journal entries', true, 84),
  ('ledger.approve', 'accounting', 'Accounting', 'Open and close the books, and approve journal entries that someone else asked for', true, 85);
INSERT INTO roles(id, name, description, position) VALUES
  ('bookkeeper', 'Bookkeeper', 'Keeps the books and sees financial statements, with the total paid in salaries. Can''t approve or close. Give it for the whole school.', 15);
INSERT INTO role_permissions(role_id, permission) VALUES
  ('owner', 'ledger.view'), ('owner', 'ledger.post'), ('owner', 'ledger.approve'), ('bookkeeper', 'ledger.view'), ('bookkeeper', 'ledger.post');

CREATE FUNCTION ledger_can(VARIADIC wanted text[]) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM tenant_grants() g WHERE g.permission = ANY (wanted) AND g.campus_id IS NULL AND g.department_id IS NULL)
$$;
CREATE FUNCTION ledger_writing() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('app.ledger', true), '') = 'on' $$;
-- The day in Nigeria, UTC+1 all year.
CREATE FUNCTION ledger_day(ms bigint) RETURNS date LANGUAGE sql IMMUTABLE AS $$ SELECT DATE '1970-01-01' + ((ms + 3600000) / 86400000)::integer $$;
-- Recording money holds this shared; opening, closing and reopening hold it alone, so nothing slips between them.
CREATE FUNCTION ledger_lock(sid text, alone boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF alone THEN PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ledger:' || sid, 0));
  ELSE PERFORM pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('ledger:' || sid, 0)); END IF;
END $$;

-- ---------- 2. tables ----------
CREATE TABLE ledger_books (
  school_id text PRIMARY KEY REFERENCES schools(id),
  starts_on date NOT NULL,
  closed_through date,          -- nothing is added on or before this day
  opened_by text REFERENCES users(id) ON DELETE SET NULL,
  opened_at bigint NOT NULL,
  CONSTRAINT ledger_books_closed CHECK (closed_through >= starts_on)
);
CREATE TABLE ledger_accounts (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES ledger_books(school_id),
  code text NOT NULL CHECK (code ~ '^[1-9][0-9]{3}$'),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  type text NOT NULL CHECK (type IN ('asset', 'liability', 'equity', 'income', 'expense')),
  is_money boolean NOT NULL DEFAULT false,   -- cash or a bank account
  system text CHECK (system IN ('cash', 'bank', 'receivable', 'payable', 'deductions', 'opening', 'fees', 'discounts', 'salaries')),
  category_id text,             -- an income or expense category keeps its own account
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at bigint NOT NULL,
  UNIQUE (school_id, id),
  UNIQUE (school_id, system),
  UNIQUE (school_id, category_id),
  FOREIGN KEY (school_id, category_id) REFERENCES finance_categories(school_id, id),
  CONSTRAINT ledger_accounts_code UNIQUE (school_id, code),
  CONSTRAINT ledger_accounts_money CHECK (NOT is_money OR type = 'asset')
);
CREATE TABLE ledger_entries (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES ledger_books(school_id),
  posted_on date NOT NULL,      -- the day it counts in the books
  happened_on date NOT NULL,    -- the day on the record; earlier than posted_on when that period was closed
  source text NOT NULL CHECK (source IN ('opening', 'invoice', 'payment', 'refund', 'discount', 'expense', 'income', 'payroll', 'journal')),
  source_id text NOT NULL,
  event text NOT NULL CHECK (event IN ('open', 'issue', 'void', 'receive', 'reverse', 'approve', 'pay', 'post')),
  memo text NOT NULL CHECK (length(memo) BETWEEN 1 AND 300),
  campus_id text,
  total_kobo bigint NOT NULL CHECK (total_kobo > 0),
  line_count integer NOT NULL CHECK (line_count > 1),
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, id),
  CONSTRAINT ledger_entries_once UNIQUE (school_id, source, source_id, event),
  FOREIGN KEY (school_id, campus_id) REFERENCES campuses(school_id, id)
);
CREATE INDEX ledger_entries_day ON ledger_entries(school_id, posted_on);
CREATE TABLE ledger_lines (
  school_id text NOT NULL,
  entry_id text NOT NULL,
  position integer NOT NULL,
  account_id text NOT NULL,
  debit_kobo bigint NOT NULL DEFAULT 0 CHECK (debit_kobo >= 0),
  credit_kobo bigint NOT NULL DEFAULT 0 CHECK (credit_kobo >= 0),
  PRIMARY KEY (entry_id, position),
  FOREIGN KEY (school_id, entry_id) REFERENCES ledger_entries(school_id, id),
  FOREIGN KEY (school_id, account_id) REFERENCES ledger_accounts(school_id, id),
  CONSTRAINT ledger_lines_one_side CHECK ((debit_kobo = 0) <> (credit_kobo = 0))
);
CREATE INDEX ledger_lines_account ON ledger_lines(school_id, account_id);
-- What happened before the books opened: already inside the opening balances, so it is never written again.
CREATE TABLE ledger_carried (
  school_id text NOT NULL REFERENCES ledger_books(school_id),
  source text NOT NULL,
  source_id text NOT NULL,
  event text NOT NULL,
  PRIMARY KEY (school_id, source, source_id, event)
);
CREATE TABLE ledger_journals (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES ledger_books(school_id),
  number text NOT NULL,
  reverses text,
  day date NOT NULL,
  memo text NOT NULL CHECK (length(memo) BETWEEN 3 AND 200),
  lines jsonb NOT NULL,         -- [{ "account": id, "debit": kobo, "credit": kobo }]
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  requested_by text REFERENCES users(id) ON DELETE SET NULL,
  requested_at bigint NOT NULL,
  decided_by text REFERENCES users(id) ON DELETE SET NULL,
  decided_at bigint,
  decision_note text NOT NULL DEFAULT '' CHECK (length(decision_note) <= 400),
  UNIQUE (school_id, id),
  UNIQUE (school_id, number),
  FOREIGN KEY (school_id, reverses) REFERENCES ledger_journals(school_id, id),
  CONSTRAINT ledger_journals_two_people CHECK (decided_by IS NULL OR status = 'cancelled' OR decided_by <> requested_by)
);
CREATE INDEX ledger_journals_list ON ledger_journals(school_id, status, requested_at DESC);
CREATE UNIQUE INDEX ledger_journals_one_reversal ON ledger_journals(reverses) WHERE status IN ('pending', 'approved');

-- ---------- 3. what each money record means in the books ----------
-- One row for each thing that happened. lines: k names a system account or "category:<id>", d is a debit and c a credit, in kobo.
CREATE VIEW ledger_events WITH (security_invoker = true) AS
  SELECT i.school_id, 'invoice'::text AS source, i.id AS source_id, 'issue'::text AS event, ledger_day(i.issued_at) AS day, 'Invoice ' || i.number AS memo, i.campus_id,
    jsonb_build_array(jsonb_build_object('k', 'receivable', 'd', x.fees - x.at_issue), jsonb_build_object('k', 'discounts', 'd', x.at_issue), jsonb_build_object('k', 'fees', 'c', x.fees)) AS lines
    FROM invoices i CROSS JOIN LATERAL (SELECT coalesce(sum(l.amount_kobo) FILTER (WHERE l.amount_kobo > 0), 0)::bigint AS fees, coalesce(-sum(l.amount_kobo) FILTER (WHERE l.amount_kobo < 0 AND r.kind IS DISTINCT FROM 'discount'), 0)::bigint AS at_issue
      FROM invoice_lines l LEFT JOIN finance_requests r ON r.id = l.request_id WHERE l.school_id = i.school_id AND l.invoice_id = i.id) x
  UNION ALL SELECT i.school_id, 'invoice', i.id, 'void', ledger_day(i.voided_at), 'Cancelled invoice ' || i.number, i.campus_id,
    jsonb_build_array(jsonb_build_object('k', 'fees', 'd', x.fees), jsonb_build_object('k', 'discounts', 'c', x.off), jsonb_build_object('k', 'receivable', 'c', x.fees - x.off))
    FROM invoices i CROSS JOIN LATERAL (SELECT coalesce(sum(l.amount_kobo) FILTER (WHERE l.amount_kobo > 0), 0)::bigint AS fees, coalesce(-sum(l.amount_kobo) FILTER (WHERE l.amount_kobo < 0), 0)::bigint AS off
      FROM invoice_lines l WHERE l.school_id = i.school_id AND l.invoice_id = i.id) x WHERE i.status = 'void'
  UNION ALL SELECT p.school_id, 'payment', p.id, 'receive', p.paid_on, 'Fees received, ' || p.receipt_number, i.campus_id,
    jsonb_build_array(jsonb_build_object('k', CASE p.method WHEN 'cash' THEN 'cash' ELSE 'bank' END, 'd', p.amount_kobo), jsonb_build_object('k', 'receivable', 'c', p.amount_kobo))
    FROM fee_payments p JOIN invoices i ON i.id = p.invoice_id
  UNION ALL SELECT p.school_id, 'payment', p.id, 'reverse', ledger_day(p.reversed_at), 'Reversed payment ' || p.receipt_number, i.campus_id,
    jsonb_build_array(jsonb_build_object('k', 'receivable', 'd', p.amount_kobo), jsonb_build_object('k', CASE p.method WHEN 'cash' THEN 'cash' ELSE 'bank' END, 'c', p.amount_kobo))
    FROM fee_payments p JOIN invoices i ON i.id = p.invoice_id WHERE p.reversed_at IS NOT NULL
  UNION ALL SELECT r.school_id, 'refund', r.id, 'pay', r.paid_on, 'Refund ' || r.number, r.campus_id,
    jsonb_build_array(jsonb_build_object('k', 'receivable', 'd', r.amount_kobo), jsonb_build_object('k', CASE r.method WHEN 'cash' THEN 'cash' ELSE 'bank' END, 'c', r.amount_kobo))
    FROM finance_requests r WHERE r.kind = 'refund' AND r.status = 'approved'
  UNION ALL SELECT r.school_id, 'discount', r.id, 'approve', ledger_day(r.decided_at), 'Discount ' || r.number, r.campus_id,
    jsonb_build_array(jsonb_build_object('k', 'discounts', 'd', r.amount_kobo), jsonb_build_object('k', 'receivable', 'c', r.amount_kobo))
    FROM finance_requests r WHERE r.kind = 'discount' AND r.status = 'approved'
  UNION ALL SELECT r.school_id, 'expense', r.id, 'approve', ledger_day(r.decided_at), r.number || ', ' || r.title || coalesce(', ' || v.name, ''), r.campus_id,
    jsonb_build_array(jsonb_build_object('k', 'category:' || r.category_id, 'd', r.amount_kobo), jsonb_build_object('k', 'payable', 'c', r.amount_kobo))
    FROM finance_requests r LEFT JOIN vendors v ON v.id = r.vendor_id WHERE r.kind = 'expense' AND r.status = 'approved'
  UNION ALL SELECT r.school_id, 'expense', r.id, 'pay', r.paid_on, 'Paid ' || r.number || ', ' || r.title || coalesce(', ' || v.name, ''), r.campus_id,
    jsonb_build_array(jsonb_build_object('k', 'payable', 'd', r.amount_kobo), jsonb_build_object('k', CASE r.method WHEN 'cash' THEN 'cash' ELSE 'bank' END, 'c', r.amount_kobo))
    FROM finance_requests r LEFT JOIN vendors v ON v.id = r.vendor_id WHERE r.kind = 'expense' AND r.status = 'approved' AND r.paid_at IS NOT NULL
  UNION ALL SELECT r.school_id, 'expense', r.id, 'reverse', ledger_day(r.reversed_at), 'Reversed expense ' || r.number || ', ' || r.title, r.campus_id,
    jsonb_build_array(jsonb_build_object('k', CASE r.method WHEN 'cash' THEN 'cash' ELSE 'bank' END, 'd', r.amount_kobo), jsonb_build_object('k', 'category:' || r.category_id, 'c', r.amount_kobo))
    FROM finance_requests r WHERE r.kind = 'expense' AND r.reversed_at IS NOT NULL
  UNION ALL SELECT o.school_id, 'income', o.id, 'receive', o.received_on, o.receipt_number || ', ' || o.title, o.campus_id,
    jsonb_build_array(jsonb_build_object('k', CASE o.method WHEN 'cash' THEN 'cash' ELSE 'bank' END, 'd', o.amount_kobo), jsonb_build_object('k', 'category:' || o.category_id, 'c', o.amount_kobo))
    FROM other_income o
  UNION ALL SELECT o.school_id, 'income', o.id, 'reverse', ledger_day(o.reversed_at), 'Reversed income ' || o.receipt_number || ', ' || o.title, o.campus_id,
    jsonb_build_array(jsonb_build_object('k', 'category:' || o.category_id, 'd', o.amount_kobo), jsonb_build_object('k', CASE o.method WHEN 'cash' THEN 'cash' ELSE 'bank' END, 'c', o.amount_kobo))
    FROM other_income o WHERE o.reversed_at IS NOT NULL
  UNION ALL SELECT p.school_id, 'payroll', p.id, 'pay', p.paid_on, 'Salaries paid, ' || p.name, NULL,
    jsonb_build_array(jsonb_build_object('k', 'salaries', 'd', x.gross), jsonb_build_object('k', 'deductions', 'c', x.gross - x.net), jsonb_build_object('k', CASE p.method WHEN 'cash' THEN 'cash' ELSE 'bank' END, 'c', x.net))
    FROM payroll_runs p CROSS JOIN LATERAL (SELECT coalesce(sum(s.gross_kobo), 0)::bigint AS gross, coalesce(sum(s.net_kobo), 0)::bigint AS net FROM payslips s WHERE s.school_id = p.school_id AND s.run_id = p.id) x WHERE p.status = 'paid';

-- ---------- 4. writing entries ----------
CREATE FUNCTION ledger_free_code(sid text, first integer) RETURNS text LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT n::text FROM generate_series(first, 9999) n WHERE NOT EXISTS (SELECT 1 FROM ledger_accounts a WHERE a.school_id = sid AND a.code = n::text) ORDER BY n LIMIT 1
$$;
-- An account for every category that has none. Runs with app.ledger and app.platform on.
CREATE FUNCTION ledger_fill_accounts(sid text) RETURNS void LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE c record;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('ledger-accounts:' || sid, 0));
  FOR c IN SELECT k.id, k.kind, k.name FROM finance_categories k WHERE k.school_id = sid AND NOT EXISTS (SELECT 1 FROM ledger_accounts a WHERE a.school_id = sid AND a.category_id = k.id) ORDER BY k.kind, k.name, k.id LOOP
    INSERT INTO ledger_accounts(id, school_id, code, name, type, category_id, created_at) VALUES (gen_random_uuid()::text, sid, ledger_free_code(sid, CASE c.kind WHEN 'income' THEN 4100 ELSE 5100 END), c.name, c.kind, c.id, (extract(epoch FROM now()) * 1000)::bigint);
  END LOOP;
END $$;
-- Writes events that aren't in the books yet. A closed period stays closed: an earlier day counts on the first open one, and keeps its own date beside it.
CREATE FUNCTION ledger_write(b ledger_books, events ledger_events[]) RETURNS integer LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE done integer;
BEGIN
  IF EXISTS (SELECT 1 FROM unnest(events) e, jsonb_to_recordset(e.lines) AS l(k text) WHERE l.k LIKE 'category:%' AND NOT EXISTS (SELECT 1 FROM ledger_accounts a WHERE a.school_id = b.school_id AND a.category_id = substr(l.k, 10))) THEN
    PERFORM ledger_fill_accounts(b.school_id);
  END IF;
  WITH fresh AS MATERIALIZED (
    SELECT gen_random_uuid()::text AS id, e.*, e.event IN ('void', 'reverse') AND EXISTS (SELECT 1 FROM ledger_carried c WHERE c.school_id = b.school_id AND c.source = e.source AND c.source_id = e.source_id AND c.event IN ('issue', 'approve', 'receive')) AS undoes_old
    FROM unnest(events) e WHERE e.school_id = b.school_id
      AND NOT EXISTS (SELECT 1 FROM ledger_entries x WHERE x.school_id = b.school_id AND x.source = e.source AND x.source_id = e.source_id AND x.event = e.event)
      AND NOT EXISTS (SELECT 1 FROM ledger_carried x WHERE x.school_id = b.school_id AND x.source = e.source AND x.source_id = e.source_id AND x.event = e.event)),
  -- Undoing something from before the books opened changes the opening balance, not this year's income or spending.
  parts AS MATERIALIZED (
    SELECT f.id, row_number() OVER (PARTITION BY f.id ORDER BY l.n)::integer AS position, a.id AS account_id, coalesce(l.d, 0) AS d, coalesce(l.c, 0) AS c
    FROM fresh f CROSS JOIN LATERAL ROWS FROM (jsonb_to_recordset(f.lines) AS (k text, d bigint, c bigint)) WITH ORDINALITY AS l(k, d, c, n)
      LEFT JOIN ledger_accounts a ON a.school_id = b.school_id AND CASE
        WHEN f.undoes_old AND (l.k IN ('fees', 'discounts') OR l.k LIKE 'category:%') THEN a.system = 'opening'
        WHEN l.k LIKE 'category:%' THEN a.category_id = substr(l.k, 10) ELSE a.system = l.k END
    WHERE coalesce(l.d, 0) <> 0 OR coalesce(l.c, 0) <> 0),
  kept AS (
    INSERT INTO ledger_entries(id, school_id, posted_on, happened_on, source, source_id, event, memo, campus_id, total_kobo, line_count, created_by)
    SELECT f.id, b.school_id, greatest(f.day, b.starts_on, b.closed_through + 1), f.day, f.source, f.source_id, f.event, left(f.memo, 300), f.campus_id, p.total, p.n, tenant_user()
    FROM fresh f JOIN (SELECT id, sum(d)::bigint AS total, count(*)::integer AS n FROM parts GROUP BY id) p ON p.id = f.id)
  INSERT INTO ledger_lines(school_id, entry_id, position, account_id, debit_kobo, credit_kobo) SELECT b.school_id, id, position, account_id, d, c FROM parts;
  GET DIAGNOSTICS done = ROW_COUNT;
  RETURN done;
END $$;
CREATE FUNCTION ledger_follow() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE platform_was text := coalesce(current_setting('app.platform', true), ''); ledger_was text := coalesce(current_setting('app.ledger', true), ''); b ledger_books; found_events ledger_events[]; what text; ids text[] := ARRAY[NEW.id];
BEGIN
  PERFORM ledger_lock(NEW.school_id, false);
  PERFORM set_config('app.platform', 'on', true), set_config('app.ledger', 'on', true);
  SELECT * INTO b FROM ledger_books WHERE school_id = NEW.school_id;
  IF FOUND THEN
    what := CASE TG_TABLE_NAME WHEN 'invoices' THEN 'invoice' WHEN 'fee_payments' THEN 'payment' WHEN 'other_income' THEN 'income' WHEN 'payroll_runs' THEN 'payroll' ELSE to_jsonb(NEW) ->> 'kind' END;
    IF TG_NAME = 'invoices_ledger' THEN -- a class is billed at once, so its first invoice writes them all and the rest find nothing left to do
      IF EXISTS (SELECT 1 FROM ledger_entries e WHERE e.school_id = NEW.school_id AND e.source = 'invoice' AND e.source_id = NEW.id AND e.event = 'issue') THEN ids := '{}';
      ELSE SELECT array_agg(i.id) INTO ids FROM invoices i WHERE i.school_id = NEW.school_id AND i.term_id = NEW.term_id AND (i.id = NEW.id OR i.issued_at >= NEW.issued_at); END IF;
    END IF;
    SELECT array_agg(e) INTO found_events FROM ledger_events e WHERE e.school_id = NEW.school_id AND e.source = what AND e.source_id = ANY (ids);
    IF found_events IS NOT NULL THEN PERFORM ledger_write(b, found_events); END IF;
  END IF;
  PERFORM set_config('app.platform', platform_was, true), set_config('app.ledger', ledger_was, true);
  RETURN NULL;
END $$;
-- An invoice is written when the work is saved, because its lines come after it.
CREATE CONSTRAINT TRIGGER invoices_ledger AFTER INSERT ON invoices DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ledger_follow();
CREATE TRIGGER invoices_ledger_void AFTER UPDATE OF status ON invoices FOR EACH ROW WHEN (OLD.status <> 'void' AND NEW.status = 'void') EXECUTE FUNCTION ledger_follow();
CREATE TRIGGER fee_payments_ledger AFTER INSERT ON fee_payments FOR EACH ROW EXECUTE FUNCTION ledger_follow();
CREATE TRIGGER fee_payments_ledger_reverse AFTER UPDATE OF reversed_at ON fee_payments FOR EACH ROW WHEN (OLD.reversed_at IS NULL AND NEW.reversed_at IS NOT NULL) EXECUTE FUNCTION ledger_follow();
CREATE TRIGGER other_income_ledger AFTER INSERT ON other_income FOR EACH ROW EXECUTE FUNCTION ledger_follow();
CREATE TRIGGER other_income_ledger_reverse AFTER UPDATE OF reversed_at ON other_income FOR EACH ROW WHEN (OLD.reversed_at IS NULL AND NEW.reversed_at IS NOT NULL) EXECUTE FUNCTION ledger_follow();
CREATE TRIGGER finance_requests_ledger AFTER UPDATE ON finance_requests FOR EACH ROW WHEN (NEW.status = 'approved' AND NEW.kind IN ('refund', 'discount', 'expense')
  AND (OLD.status <> 'approved' OR (OLD.paid_at IS NULL AND NEW.paid_at IS NOT NULL) OR (OLD.reversed_at IS NULL AND NEW.reversed_at IS NOT NULL))) EXECUTE FUNCTION ledger_follow();
CREATE TRIGGER payroll_runs_ledger AFTER UPDATE OF status ON payroll_runs FOR EACH ROW WHEN (OLD.status <> 'paid' AND NEW.status = 'paid') EXECUTE FUNCTION ledger_follow();

-- ---------- 5. rules no entry can break ----------
CREATE FUNCTION guard_ledger_entry() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE b ledger_books;
BEGIN
  SELECT * INTO b FROM ledger_books WHERE school_id = NEW.school_id;
  IF NEW.posted_on < b.starts_on OR NEW.posted_on <= b.closed_through THEN RAISE EXCEPTION 'that period is closed' USING ERRCODE = '23514', CONSTRAINT = 'ledger_closed'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ledger_entries_guard BEFORE INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION guard_ledger_entry();
-- Checked for every entry touched, over all its lines, so an entry can't arrive unbalanced or grow later.
CREATE FUNCTION ledger_balances() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE ids text[]; was text := coalesce(current_setting('app.ledger', true), ''); wrong boolean;
BEGIN
  IF TG_TABLE_NAME = 'ledger_entries' THEN SELECT array_agg(id) INTO ids FROM added; ELSE SELECT array_agg(DISTINCT to_jsonb(added) ->> 'entry_id') INTO ids FROM added; END IF;
  PERFORM set_config('app.ledger', 'on', true);
  SELECT EXISTS (SELECT 1 FROM ledger_entries e LEFT JOIN LATERAL (SELECT sum(l.debit_kobo) AS d, sum(l.credit_kobo) AS c, count(*) AS n FROM ledger_lines l WHERE l.entry_id = e.id) x ON true
    WHERE e.id = ANY (ids) AND (x.d, x.c, x.n) IS DISTINCT FROM (e.total_kobo::numeric, e.total_kobo::numeric, e.line_count::bigint)) INTO wrong;
  PERFORM set_config('app.ledger', was, true);
  IF wrong THEN RAISE EXCEPTION 'debits and credits must be equal' USING ERRCODE = '23514', CONSTRAINT = 'ledger_balanced'; END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER ledger_entries_balance AFTER INSERT ON ledger_entries REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION ledger_balances();
CREATE TRIGGER ledger_lines_balance AFTER INSERT ON ledger_lines REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION ledger_balances();

-- ---------- 6. opening, closing, reopening ----------
-- Cash and bank are what the school counted. What families owe and bills to pay come from the records before that day; the rest is the opening balance.
CREATE FUNCTION ledger_open(first_day date, cash_kobo bigint, bank_kobo bigint, at bigint) RETURNS void LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE sid text := tenant_school(); platform_was text := coalesce(current_setting('app.platform', true), ''); ledger_was text := coalesce(current_setting('app.ledger', true), ''); b ledger_books; owed bigint; bills bigint; part text; found_events ledger_events[];
BEGIN
  IF NOT ledger_can('ledger.approve') THEN RAISE EXCEPTION 'permission denied: opening the books' USING ERRCODE = '42501'; END IF;
  IF first_day IS NULL OR cash_kobo IS NULL OR bank_kobo IS NULL OR cash_kobo < 0 OR bank_kobo < 0 OR first_day > ledger_day(at) THEN RAISE EXCEPTION 'opening details' USING ERRCODE = '23514', CONSTRAINT = 'ledger_opening'; END IF;
  PERFORM ledger_lock(sid, true);
  PERFORM set_config('app.platform', 'on', true), set_config('app.ledger', 'on', true);
  INSERT INTO ledger_books(school_id, starts_on, opened_by, opened_at) VALUES (sid, first_day, tenant_user(), at) RETURNING * INTO b;
  INSERT INTO ledger_accounts(id, school_id, code, name, type, is_money, system, created_at) SELECT gen_random_uuid()::text, sid, x.code, x.name, x.type, x.system IN ('cash', 'bank'), x.system, at FROM (VALUES
    ('1000', 'Cash in hand', 'asset', 'cash'), ('1010', 'Bank', 'asset', 'bank'), ('1100', 'Fees owed by families', 'asset', 'receivable'), ('2000', 'Bills to pay', 'liability', 'payable'),
    ('2100', 'Salary deductions to pay over', 'liability', 'deductions'), ('3000', 'Opening balances', 'equity', 'opening'), ('4000', 'School fees', 'income', 'fees'), ('4010', 'Discounts and scholarships', 'income', 'discounts'),
    ('5000', 'Salaries', 'expense', 'salaries')) AS x(code, name, type, system);
  PERFORM ledger_fill_accounts(sid);
  INSERT INTO ledger_carried(school_id, source, source_id, event) SELECT sid, e.source, e.source_id, e.event FROM ledger_events e WHERE e.school_id = sid AND e.day < first_day;
  SELECT coalesce(sum(coalesce(l.d, 0) - coalesce(l.c, 0)) FILTER (WHERE l.k = 'receivable'), 0), coalesce(sum(coalesce(l.c, 0) - coalesce(l.d, 0)) FILTER (WHERE l.k = 'payable'), 0) INTO owed, bills
    FROM ledger_events e, jsonb_to_recordset(e.lines) AS l(k text, d bigint, c bigint) WHERE e.school_id = sid AND e.day < first_day;
  WITH parts AS MATERIALIZED (SELECT row_number() OVER (ORDER BY a.code)::integer AS position, a.id, greatest(x.n, 0) AS d, greatest(-x.n, 0) AS c
      FROM (VALUES ('cash', cash_kobo), ('bank', bank_kobo), ('receivable', owed), ('payable', -bills), ('opening', -(cash_kobo + bank_kobo + owed - bills))) AS x(k, n) JOIN ledger_accounts a ON a.school_id = sid AND a.system = x.k WHERE x.n <> 0),
  entry AS MATERIALIZED (SELECT gen_random_uuid()::text AS id),
  kept AS (INSERT INTO ledger_entries(id, school_id, posted_on, happened_on, source, source_id, event, memo, total_kobo, line_count, created_by)
    SELECT e.id, sid, first_day, first_day, 'opening', sid, 'open', 'Opening balances', p.total, p.n, tenant_user() FROM entry e, (SELECT sum(d)::bigint AS total, count(*)::integer AS n FROM parts) p WHERE p.n > 0)
  INSERT INTO ledger_lines(school_id, entry_id, position, account_id, debit_kobo, credit_kobo) SELECT sid, e.id, p.position, p.id, p.d, p.c FROM entry e, parts p;
  FOREACH part IN ARRAY ARRAY['invoice', 'payment', 'refund', 'discount', 'expense', 'income', 'payroll'] LOOP
    SELECT array_agg(e) INTO found_events FROM ledger_events e WHERE e.school_id = sid AND e.source = part AND e.day >= first_day;
    IF found_events IS NOT NULL THEN PERFORM ledger_write(b, found_events); END IF;
  END LOOP;
  PERFORM set_config('app.platform', platform_was, true), set_config('app.ledger', ledger_was, true);
END $$;
-- through: the last closed day, or NULL to have nothing closed. Moving it back reopens a period.
CREATE FUNCTION ledger_close(through date, at bigint) RETURNS void LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE sid text := tenant_school(); ledger_was text := coalesce(current_setting('app.ledger', true), ''); done integer; waiting boolean;
BEGIN
  IF NOT ledger_can('ledger.approve') THEN RAISE EXCEPTION 'permission denied: closing the books' USING ERRCODE = '42501'; END IF;
  IF through >= ledger_day(at) THEN RAISE EXCEPTION 'only days that are over' USING ERRCODE = '23514', CONSTRAINT = 'ledger_too_soon'; END IF;
  PERFORM ledger_lock(sid, true);
  PERFORM set_config('app.ledger', 'on', true);
  SELECT EXISTS (SELECT 1 FROM ledger_journals j WHERE j.school_id = sid AND j.status = 'pending' AND j.day <= through) INTO waiting;
  IF waiting THEN RAISE EXCEPTION 'a journal is waiting' USING ERRCODE = '23514', CONSTRAINT = 'ledger_waiting'; END IF;
  UPDATE ledger_books SET closed_through = through WHERE school_id = sid;
  GET DIAGNOSTICS done = ROW_COUNT;
  PERFORM set_config('app.ledger', ledger_was, true);
  IF done <> 1 THEN RAISE EXCEPTION 'the books are not open' USING ERRCODE = '23503'; END IF;
END $$;

-- ---------- 7. journals: one person asks, another approves ----------
CREATE FUNCTION check_ledger_journal(j ledger_journals) RETURNS void LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE b ledger_books; bad boolean; debits numeric; credits numeric; n integer;
BEGIN
  SELECT * INTO b FROM ledger_books WHERE school_id = j.school_id;
  IF j.day < b.starts_on OR j.day <= b.closed_through THEN RAISE EXCEPTION 'that period is closed' USING ERRCODE = '23514', CONSTRAINT = 'ledger_closed'; END IF;
  IF jsonb_typeof(j.lines) <> 'array' OR jsonb_array_length(j.lines) NOT BETWEEN 2 AND 40 THEN RAISE EXCEPTION 'journal lines' USING ERRCODE = '23514', CONSTRAINT = 'ledger_journal_lines'; END IF;
  SELECT bool_or(coalesce(l.debit, 0) < 0 OR coalesce(l.credit, 0) < 0 OR (coalesce(l.debit, 0) = 0) = (coalesce(l.credit, 0) = 0) OR greatest(l.debit, l.credit) > 100000000000000
      OR a.id IS NULL OR coalesce(a.system, '') IN ('receivable', 'payable') OR (j.reverses IS NULL AND a.status <> 'active')), sum(l.debit), sum(l.credit), count(*) INTO bad, debits, credits, n
    FROM jsonb_to_recordset(j.lines) AS l(account text, debit bigint, credit bigint) LEFT JOIN ledger_accounts a ON a.school_id = j.school_id AND a.id = l.account;
  IF bad IS DISTINCT FROM false THEN RAISE EXCEPTION 'journal lines' USING ERRCODE = '23514', CONSTRAINT = 'ledger_journal_lines'; END IF;
  IF debits IS DISTINCT FROM credits THEN RAISE EXCEPTION 'debits and credits must be equal' USING ERRCODE = '23514', CONSTRAINT = 'ledger_balanced'; END IF;
END $$;
CREATE FUNCTION guard_ledger_journal() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE me text := tenant_user(); changed jsonb; was text := coalesce(current_setting('app.ledger', true), '');
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT ledger_can('ledger.post') THEN RAISE EXCEPTION 'permission denied: asking for a journal' USING ERRCODE = '42501'; END IF;
    PERFORM ledger_lock(NEW.school_id, false);
    NEW.status := 'pending'; NEW.requested_by := me; NEW.decided_by := NULL; NEW.decided_at := NULL; NEW.decision_note := '';
    IF NEW.reverses IS NOT NULL THEN -- the same lines the other way round, whatever was sent
      SELECT jsonb_agg(jsonb_build_object('account', l.account, 'debit', coalesce(l.credit, 0), 'credit', coalesce(l.debit, 0))) INTO NEW.lines
        FROM ledger_journals j, jsonb_to_recordset(j.lines) AS l(account text, debit bigint, credit bigint) WHERE j.id = NEW.reverses AND j.school_id = NEW.school_id AND j.status = 'approved' AND j.reverses IS NULL;
      IF NEW.lines IS NULL THEN RAISE EXCEPTION 'only a posted journal is reversed' USING ERRCODE = '23514', CONSTRAINT = 'ledger_not_reversible'; END IF;
    END IF;
    PERFORM check_ledger_journal(NEW);
    RETURN NEW;
  END IF;
  IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'requested_by', 'decided_by') THEN RETURN NEW; END IF;
  SELECT coalesce(jsonb_object_agg(n.key, n.value), '{}') INTO changed FROM jsonb_each(to_jsonb(NEW)) n WHERE n.value IS DISTINCT FROM to_jsonb(OLD) -> n.key;
  IF OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected') AND changed - ARRAY['status', 'decided_by', 'decided_at', 'decision_note'] = '{}' THEN
    IF NOT ledger_can('ledger.approve') THEN RAISE EXCEPTION 'permission denied: approving a journal' USING ERRCODE = '42501'; END IF;
    IF OLD.requested_by = me OR NEW.decided_by IS DISTINCT FROM me THEN RAISE EXCEPTION 'nobody approves their own journal' USING ERRCODE = '23514', CONSTRAINT = 'ledger_journals_two_people'; END IF;
    IF NEW.decided_at IS NULL THEN RAISE EXCEPTION 'when was it decided' USING ERRCODE = '23514'; END IF;
    IF NEW.status = 'approved' THEN
      PERFORM ledger_lock(NEW.school_id, false);
      PERFORM check_ledger_journal(NEW);
      PERFORM set_config('app.ledger', 'on', true);
      WITH parts AS MATERIALIZED (SELECT l.n::integer AS position, l.account, coalesce(l.debit, 0) AS d, coalesce(l.credit, 0) AS c FROM ROWS FROM (jsonb_to_recordset(NEW.lines) AS (account text, debit bigint, credit bigint)) WITH ORDINALITY AS l(account, debit, credit, n)),
      entry AS MATERIALIZED (SELECT gen_random_uuid()::text AS id),
      kept AS (INSERT INTO ledger_entries(id, school_id, posted_on, happened_on, source, source_id, event, memo, total_kobo, line_count, created_by)
        SELECT e.id, NEW.school_id, NEW.day, NEW.day, 'journal', NEW.id, 'post', NEW.number || ', ' || NEW.memo, p.total, p.n, me FROM entry e, (SELECT sum(d)::bigint AS total, count(*)::integer AS n FROM parts) p)
      INSERT INTO ledger_lines(school_id, entry_id, position, account_id, debit_kobo, credit_kobo) SELECT NEW.school_id, e.id, p.position, p.account, p.d, p.c FROM entry e, parts p;
      PERFORM set_config('app.ledger', was, true);
    END IF;
  ELSIF OLD.status = 'pending' AND NEW.status = 'cancelled' AND OLD.requested_by = me AND changed - ARRAY['status', 'decided_at'] = '{}' THEN NULL;
  ELSE RAISE EXCEPTION 'this journal was already decided' USING ERRCODE = '23514', CONSTRAINT = 'ledger_already_decided';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ledger_journals_guard BEFORE INSERT OR UPDATE ON ledger_journals FOR EACH ROW EXECUTE FUNCTION guard_ledger_journal();

-- ---------- 8. do the books agree with the records? ----------
-- Worked out from the invoices and requests themselves, not from the events above, so a mistake there shows.
CREATE FUNCTION ledger_checks() RETURNS TABLE(name text, books bigint, records bigint) LANGUAGE plpgsql STABLE SET search_path = gradepath, pg_catalog AS $$
DECLARE sid text := tenant_school(); platform_was text := coalesce(current_setting('app.platform', true), ''); ledger_was text := coalesce(current_setting('app.ledger', true), '');
BEGIN
  IF NOT ledger_can('ledger.view', 'ledger.post', 'ledger.approve') THEN RAISE EXCEPTION 'permission denied: checking the books' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('app.platform', 'on', true), set_config('app.ledger', 'on', true);
  RETURN QUERY SELECT 'receivable'::text, (SELECT coalesce(sum(l.debit_kobo - l.credit_kobo), 0)::bigint FROM ledger_lines l JOIN ledger_accounts a ON a.id = l.account_id WHERE l.school_id = sid AND a.system = 'receivable'),
    ((SELECT coalesce(sum(i.total_kobo), 0) FROM invoices i WHERE i.school_id = sid AND i.status = 'open') - (SELECT coalesce(sum(p.amount_kobo), 0) FROM fee_payments p WHERE p.school_id = sid AND p.reversed_at IS NULL)
      + (SELECT coalesce(sum(r.amount_kobo), 0) FROM finance_requests r WHERE r.school_id = sid AND r.kind = 'refund' AND r.status = 'approved'))::bigint;
  RETURN QUERY SELECT 'payable'::text, (SELECT coalesce(sum(l.credit_kobo - l.debit_kobo), 0)::bigint FROM ledger_lines l JOIN ledger_accounts a ON a.id = l.account_id WHERE l.school_id = sid AND a.system = 'payable'),
    (SELECT coalesce(sum(r.amount_kobo), 0)::bigint FROM finance_requests r WHERE r.school_id = sid AND r.kind = 'expense' AND r.status = 'approved' AND r.paid_at IS NULL);
  RETURN QUERY SELECT 'balanced'::text, coalesce(sum(l.debit_kobo), 0)::bigint, coalesce(sum(l.credit_kobo), 0)::bigint FROM ledger_lines l WHERE l.school_id = sid;
  PERFORM set_config('app.platform', platform_was, true), set_config('app.ledger', ledger_was, true);
END $$;

-- ---------- 9. who may do what ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ledger_books', 'ledger_accounts', 'ledger_entries', 'ledger_lines', 'ledger_carried', 'ledger_journals'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (ledger_writing() OR (school_id = tenant_school() AND (SELECT ledger_can(''ledger.view'', ''ledger.post'', ''ledger.approve''))))', t || '_read', t);
    EXECUTE format('REVOKE UPDATE, DELETE ON %I FROM gradepath_app', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['ledger_books', 'ledger_entries', 'ledger_lines', 'ledger_carried'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK (ledger_writing())', t || '_insert', t);
  END LOOP;
END $$;
REVOKE INSERT, UPDATE, DELETE ON ledger_events FROM gradepath_app;
GRANT UPDATE (closed_through) ON ledger_books TO gradepath_app;
GRANT UPDATE (name, status) ON ledger_accounts TO gradepath_app;
GRANT UPDATE (status, decided_by, decided_at, decision_note) ON ledger_journals TO gradepath_app;
CREATE POLICY ledger_books_update ON ledger_books FOR UPDATE USING (ledger_writing()) WITH CHECK (ledger_writing());
-- The built-in accounts and the ones that follow a category can't be added, renamed or archived by hand.
CREATE POLICY ledger_accounts_insert ON ledger_accounts FOR INSERT WITH CHECK (ledger_writing() OR (school_id = tenant_school() AND system IS NULL AND category_id IS NULL AND (SELECT ledger_can('ledger.post'))));
CREATE POLICY ledger_accounts_update ON ledger_accounts FOR UPDATE USING (school_id = tenant_school() AND system IS NULL AND category_id IS NULL AND (SELECT ledger_can('ledger.post')))
  WITH CHECK (school_id = tenant_school() AND system IS NULL AND category_id IS NULL);
CREATE POLICY ledger_journals_insert ON ledger_journals FOR INSERT WITH CHECK (school_id = tenant_school() AND requested_by = tenant_user() AND (SELECT ledger_can('ledger.post')));
CREATE POLICY ledger_journals_update ON ledger_journals FOR UPDATE USING (school_id = tenant_school() AND (SELECT ledger_can('ledger.post', 'ledger.approve'))) WITH CHECK (school_id = tenant_school());
-- A paid payroll reaches the books as one total, even when the person opening them can't see salaries. Nobody else reads more than before.
ALTER POLICY payroll_runs_read ON payroll_runs USING (ledger_writing() OR (school_id = tenant_school() AND (SELECT salary_can('salary.view', 'salary.manage', 'salary.approve'))));
ALTER POLICY payslips_read ON payslips USING (ledger_writing() OR (school_id = tenant_school() AND ((SELECT salary_can('salary.view', 'salary.manage', 'salary.approve'))
  OR (user_id = tenant_user() AND paid_on IS NOT NULL AND tenant_module('payroll') AND tenant_has_role(ARRAY['owner', 'admin', 'teacher'])))));

INSERT INTO schema_migrations(version) VALUES (25);
COMMIT;
