-- Manual, reviewed rollback of 012. THIS DELETES organisations, campus links and every institutional plan, invoice and
-- payment record. Export the billing tables first (they are financial records) and get the owner's written approval.
-- Schools, centres and the student Plus tables are not touched. Audit entries stay, without the organisation link.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DROP POLICY IF EXISTS audit_org_insert ON audit_log;
DROP POLICY IF EXISTS audit_org_read ON audit_log;
ALTER TABLE audit_log DROP COLUMN IF EXISTS organisation_id;
DROP TABLE IF EXISTS billing_events, billing_payments, billing_invoices, billing_subscriptions, billing_accounts, billing_plans CASCADE;
DROP TABLE IF EXISTS organisation_campus_access, organisation_join_codes, organisation_schools, organisation_invites, organisation_members, organisations CASCADE;
DROP SEQUENCE IF EXISTS billing_number_seq;
DROP FUNCTION IF EXISTS org_is_new(), org_has_role(text[]), tenant_org();
DELETE FROM schema_migrations WHERE version = 12;
COMMIT;
