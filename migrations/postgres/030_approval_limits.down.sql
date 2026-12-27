-- Undoes 030. The limits and the record of approvals before the last one are lost, so back up first. No request or money is lost.
-- It stops while a request sent under a limit still waits: without its steps, anyone who approves money could approve any amount.
-- Approve, reject or cancel those first.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM finance_requests WHERE status = 'pending' AND steps <> '[]') THEN RAISE EXCEPTION 'requests sent under an approval limit are still waiting: decide on them first'; END IF;
END $$;
CREATE OR REPLACE FUNCTION may_grant(rid text, cid text, did text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT rid <> 'owner' AND held_covers('roles.assign', cid, did)
    AND EXISTS (SELECT 1 FROM roles r WHERE r.id = rid AND (r.school_id IS NULL OR r.school_id = tenant_school()))
    AND NOT EXISTS (SELECT 1 FROM role_permissions p WHERE p.role_id = rid AND NOT held_covers(p.permission, cid, did))
$$;
CREATE OR REPLACE FUNCTION guard_finance_decision() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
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
DROP TRIGGER finance_requests_limits ON finance_requests;
DROP TABLE finance_approvals;
DROP TABLE approval_limits;
DROP FUNCTION apply_finance_approval(), guard_finance_approval(), set_finance_steps(), check_finance_decider(finance_requests, text), step_after(jsonb, integer), may_take_step(jsonb, integer, text), holds_money_role(text, text), guard_approval_limits();
DROP INDEX finance_requests_asker;
ALTER TABLE finance_requests DROP COLUMN steps, DROP COLUMN step, DROP COLUMN counted_kobo, DROP COLUMN counted_with;
DELETE FROM role_permissions WHERE permission = 'finance.limits';
DELETE FROM permissions WHERE key = 'finance.limits';
DELETE FROM schema_migrations WHERE version = 30;
COMMIT;
