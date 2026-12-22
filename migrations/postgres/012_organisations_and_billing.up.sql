-- Organisations (one owner, several campuses) and GradePath's own billing of schools, organisations and CBT centres.
-- A campus stays an ordinary school: its records remain behind its own school policies, and joining needs the school
-- owner's agreement. Billing tables are readable and writable only in the platform context, after a role check in
-- server/institution-billing.mjs. This is separate from school fees (010) and from the student Plus tables (001).
-- Additive only.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

CREATE FUNCTION tenant_org() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULLIF(pg_catalog.current_setting('app.org_id', true), '') $$;

CREATE TABLE organisations (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);
-- all_campuses = false limits a person to the campuses listed in organisation_campus_access.
CREATE TABLE organisation_members (
  organisation_id text NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'viewer')),
  all_campuses boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  PRIMARY KEY (organisation_id, user_id),
  CHECK (role = 'viewer' OR all_campuses)
);
CREATE INDEX organisation_members_user ON organisation_members(user_id);

CREATE FUNCTION org_has_role(wanted text[]) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR EXISTS (SELECT 1 FROM organisation_members m WHERE m.organisation_id = tenant_org() AND m.user_id = tenant_user()
    AND m.status = 'active' AND m.role = ANY (wanted))
$$;

CREATE TABLE organisation_invites (
  id text PRIMARY KEY,
  organisation_id text NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (email = lower(email) AND length(email) BETWEEN 3 AND 120),
  role text NOT NULL CHECK (role IN ('admin', 'viewer')),
  campus_ids text[] NOT NULL DEFAULT '{}',
  token_hash text NOT NULL UNIQUE,
  expires_at bigint NOT NULL,
  accepted_at bigint,
  revoked_at bigint,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL
);
CREATE INDEX organisation_invites_org ON organisation_invites(organisation_id);
-- A school joins with a one-time code that its own owner redeems. A school belongs to one organisation at a time.
CREATE TABLE organisation_schools (
  id text PRIMARY KEY,
  organisation_id text NOT NULL REFERENCES organisations(id),
  school_id text NOT NULL REFERENCES schools(id),
  campus_name text NOT NULL DEFAULT '' CHECK (length(campus_name) <= 80),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
  joined_by text REFERENCES users(id) ON DELETE SET NULL,
  joined_at bigint NOT NULL,
  ended_at bigint
);
CREATE UNIQUE INDEX organisation_schools_one ON organisation_schools(school_id) WHERE status = 'active';
CREATE INDEX organisation_schools_org ON organisation_schools(organisation_id);
CREATE TABLE organisation_join_codes (
  id text PRIMARY KEY,
  organisation_id text NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  campus_name text NOT NULL DEFAULT '' CHECK (length(campus_name) <= 80),
  code_hash text NOT NULL UNIQUE,
  expires_at bigint NOT NULL,
  used_at bigint,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL
);
CREATE INDEX organisation_join_codes_org ON organisation_join_codes(organisation_id);
CREATE TABLE organisation_campus_access (
  organisation_id text NOT NULL,
  user_id text NOT NULL,
  school_id text NOT NULL REFERENCES schools(id),
  PRIMARY KEY (organisation_id, user_id, school_id),
  FOREIGN KEY (organisation_id, user_id) REFERENCES organisation_members(organisation_id, user_id) ON DELETE CASCADE
);

ALTER TABLE audit_log ADD COLUMN organisation_id text REFERENCES organisations(id);
CREATE INDEX audit_log_org ON audit_log(organisation_id, at DESC) WHERE organisation_id IS NOT NULL;
CREATE POLICY audit_org_insert ON audit_log FOR INSERT WITH CHECK (organisation_id IS NOT NULL AND organisation_id = tenant_org() AND school_id IS NULL AND centre_id IS NULL);
CREATE POLICY audit_org_read ON audit_log FOR SELECT USING (organisation_id IS NOT NULL AND organisation_id = tenant_org() AND org_has_role(ARRAY['owner', 'admin']));

-- ---------- billing ----------
-- Prices and limits are set by GradePath's owner in the admin console. A paid plan can't be sold until it has a price.
-- limits: {"students": 500, ...}. A missing key means no limit for that item.
CREATE TABLE billing_plans (
  code text PRIMARY KEY CHECK (code ~ '^[a-z0-9-]{3,40}$'),
  category text NOT NULL CHECK (category IN ('school', 'organisation', 'centre')),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 300),
  interval text NOT NULL CHECK (interval IN ('free', 'weekly', 'monthly', 'annual')),
  amount_kobo bigint CHECK (amount_kobo BETWEEN 10000 AND 100000000000),
  trial_days integer NOT NULL DEFAULT 0 CHECK (trial_days BETWEEN 0 AND 90),
  limits jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(limits) = 'object'),
  on_sale boolean NOT NULL DEFAULT false,
  sort integer NOT NULL DEFAULT 0,
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL,
  CHECK (interval = 'free' OR NOT on_sale OR amount_kobo IS NOT NULL),
  CHECK (interval <> 'free' OR amount_kobo IS NULL)
);
CREATE UNIQUE INDEX billing_plans_free ON billing_plans(category) WHERE interval = 'free';
INSERT INTO billing_plans(code, category, name, description, interval, sort, updated_at) VALUES
  ('school-free', 'school', 'Free', 'What a school has without a paid plan.', 'free', 0, 0),
  ('school-monthly', 'school', 'School monthly', '', 'monthly', 1, 0),
  ('school-annual', 'school', 'School annual', '', 'annual', 2, 0),
  ('organisation-free', 'organisation', 'Free', 'What an organisation has without a paid plan.', 'free', 0, 0),
  ('organisation-annual', 'organisation', 'Institution annual', 'One plan for every campus.', 'annual', 1, 0),
  ('centre-free', 'centre', 'Free', 'What a CBT centre has without a paid plan.', 'free', 0, 0),
  ('centre-weekly', 'centre', 'Centre weekly', '', 'weekly', 1, 0),
  ('centre-monthly', 'centre', 'Centre monthly', '', 'monthly', 2, 0);

CREATE TABLE billing_accounts (
  id text PRIMARY KEY,
  category text NOT NULL CHECK (category IN ('school', 'organisation', 'centre')),
  school_id text UNIQUE REFERENCES schools(id),
  organisation_id text UNIQUE REFERENCES organisations(id),
  centre_id text UNIQUE REFERENCES centres(id),
  trial_used_at bigint,
  suspended_at bigint,
  suspend_reason text NOT NULL DEFAULT '' CHECK (length(suspend_reason) <= 200),
  created_at bigint NOT NULL,
  CHECK (num_nonnulls(school_id, organisation_id, centre_id) = 1),
  CHECK ((category = 'school') = (school_id IS NOT NULL) AND (category = 'organisation') = (organisation_id IS NOT NULL))
);
-- One row per account: the current period. History is in the invoices.
CREATE TABLE billing_subscriptions (
  account_id text PRIMARY KEY REFERENCES billing_accounts(id),
  plan_code text NOT NULL REFERENCES billing_plans(code),
  trial boolean NOT NULL DEFAULT false,
  started_at bigint NOT NULL,
  period_start bigint NOT NULL,
  period_end bigint NOT NULL,
  paid_kobo bigint NOT NULL DEFAULT 0 CHECK (paid_kobo >= 0),
  cancel_at_end boolean NOT NULL DEFAULT false,
  next_plan_code text REFERENCES billing_plans(code),
  ended_at bigint,
  updated_at bigint NOT NULL,
  CHECK (period_end > period_start)
);
CREATE TABLE billing_invoices (
  id text PRIMARY KEY,
  account_id text NOT NULL REFERENCES billing_accounts(id),
  number text NOT NULL UNIQUE,
  plan_code text NOT NULL REFERENCES billing_plans(code),
  purpose text NOT NULL CHECK (purpose IN ('new', 'renewal', 'upgrade')),
  price_kobo bigint NOT NULL CHECK (price_kobo > 0),
  credit_kobo bigint NOT NULL DEFAULT 0 CHECK (credit_kobo >= 0),
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0 AND amount_kobo = price_kobo - credit_kobo),
  reference text NOT NULL UNIQUE,
  mode text NOT NULL CHECK (mode IN ('test', 'live')),
  checkout_url text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'void')),
  failures integer NOT NULL DEFAULT 0,
  last_failed_at bigint,
  period_start bigint,
  period_end bigint,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  paid_at bigint
);
CREATE UNIQUE INDEX billing_invoices_open ON billing_invoices(account_id) WHERE status = 'open';
CREATE INDEX billing_invoices_account ON billing_invoices(account_id, created_at DESC);
CREATE TABLE billing_payments (
  id text PRIMARY KEY,
  invoice_id text NOT NULL UNIQUE REFERENCES billing_invoices(id),
  account_id text NOT NULL REFERENCES billing_accounts(id),
  receipt_number text NOT NULL UNIQUE,
  provider_id bigint,
  mode text NOT NULL CHECK (mode IN ('test', 'live')),
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
  paid_at bigint NOT NULL,
  refunded_kobo bigint NOT NULL DEFAULT 0 CHECK (refunded_kobo BETWEEN 0 AND amount_kobo),
  refunded_at bigint,
  created_at bigint NOT NULL
);
CREATE INDEX billing_payments_account ON billing_payments(account_id, paid_at DESC);
CREATE INDEX billing_payments_when ON billing_payments(mode, paid_at);
-- Every signed webhook is handled once, however many times Paystack sends it.
CREATE TABLE billing_events (
  id text PRIMARY KEY,
  event text NOT NULL CHECK (length(event) <= 60),
  received_at bigint NOT NULL
);
CREATE SEQUENCE billing_number_seq;

-- ---------- row-level security ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['organisations','organisation_members','organisation_invites','organisation_schools','organisation_join_codes','organisation_campus_access',
      'billing_plans','billing_accounts','billing_subscriptions','billing_invoices','billing_payments','billing_events'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['billing_plans','billing_accounts','billing_subscriptions','billing_invoices','billing_payments','billing_events'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I USING (tenant_platform()) WITH CHECK (tenant_platform())', t || '_platform', t);
  END LOOP;
END $$;
CREATE POLICY organisations_read ON organisations FOR SELECT USING (tenant_platform() OR id = tenant_org()
  OR EXISTS (SELECT 1 FROM organisation_members m WHERE m.organisation_id = organisations.id AND m.user_id = tenant_user() AND m.status = 'active'));
CREATE POLICY organisations_insert ON organisations FOR INSERT WITH CHECK (tenant_platform() OR (id = tenant_org() AND created_by = tenant_user() AND status = 'active'));
CREATE POLICY organisations_update ON organisations FOR UPDATE USING (tenant_platform()) WITH CHECK (tenant_platform());

CREATE FUNCTION org_is_new() RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT NOT EXISTS (SELECT 1 FROM organisation_members m WHERE m.organisation_id = tenant_org())
    AND EXISTS (SELECT 1 FROM organisations o WHERE o.id = tenant_org() AND o.created_by = tenant_user())
$$;
CREATE POLICY organisation_members_read ON organisation_members FOR SELECT USING (tenant_platform() OR organisation_id = tenant_org() OR user_id = tenant_user());
CREATE POLICY organisation_members_insert ON organisation_members FOR INSERT WITH CHECK (tenant_platform() OR (organisation_id = tenant_org() AND org_is_new() AND user_id = tenant_user() AND role = 'owner'));
CREATE POLICY organisation_members_update ON organisation_members FOR UPDATE USING (organisation_id = tenant_org() AND org_has_role(ARRAY['owner']) AND role <> 'owner') WITH CHECK (organisation_id = tenant_org() AND role <> 'owner');
CREATE POLICY organisation_members_platform ON organisation_members FOR UPDATE USING (tenant_platform()) WITH CHECK (tenant_platform());

CREATE POLICY organisation_invites_org ON organisation_invites USING (tenant_platform() OR (organisation_id = tenant_org() AND org_has_role(ARRAY['owner']))) WITH CHECK (tenant_platform() OR (organisation_id = tenant_org() AND org_has_role(ARRAY['owner'])));
CREATE POLICY organisation_invites_holder ON organisation_invites FOR SELECT USING (token_hash = credential_hash());
CREATE POLICY organisation_codes_org ON organisation_join_codes USING (tenant_platform() OR (organisation_id = tenant_org() AND org_has_role(ARRAY['owner', 'admin']))) WITH CHECK (tenant_platform() OR (organisation_id = tenant_org() AND org_has_role(ARRAY['owner', 'admin'])));
CREATE POLICY organisation_codes_holder ON organisation_join_codes FOR SELECT USING (code_hash = credential_hash());
CREATE POLICY organisation_access_org ON organisation_campus_access USING (tenant_platform() OR (organisation_id = tenant_org() AND org_has_role(ARRAY['owner', 'admin', 'viewer']))) WITH CHECK (tenant_platform() OR (organisation_id = tenant_org() AND org_has_role(ARRAY['owner'])));
-- A school's own admins can see and end the link; an organisation can end it but never create one without the school.
CREATE POLICY organisation_schools_read ON organisation_schools FOR SELECT USING (tenant_platform() OR (organisation_id = tenant_org() AND org_has_role(ARRAY['owner', 'admin', 'viewer'])) OR (school_id = tenant_school() AND tenant_has_role(ARRAY['owner', 'admin'])));
CREATE POLICY organisation_schools_insert ON organisation_schools FOR INSERT WITH CHECK (tenant_platform());
CREATE POLICY organisation_schools_end ON organisation_schools FOR UPDATE USING (tenant_platform() OR (organisation_id = tenant_org() AND org_has_role(ARRAY['owner'])) OR (school_id = tenant_school() AND tenant_has_role(ARRAY['owner'])))
  WITH CHECK (tenant_platform() OR (status = 'ended' AND (organisation_id = tenant_org() OR school_id = tenant_school())));

REVOKE DELETE ON organisations, organisation_members, organisation_schools, billing_plans, billing_accounts, billing_subscriptions, billing_invoices, billing_payments, billing_events FROM gradepath_app;
REVOKE UPDATE ON billing_payments, billing_events, organisation_schools FROM gradepath_app;
GRANT UPDATE (refunded_kobo, refunded_at) ON billing_payments TO gradepath_app;
GRANT UPDATE (status, ended_at) ON organisation_schools TO gradepath_app;
GRANT USAGE ON SEQUENCE billing_number_seq TO gradepath_app;

INSERT INTO schema_migrations(version) VALUES (12);
COMMIT;
