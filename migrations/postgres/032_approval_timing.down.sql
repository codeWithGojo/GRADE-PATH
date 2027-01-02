-- Undoes 032. Stand-ins, deadlines and who stood in for whom are lost, so back up first. No request, approval or money is lost.
-- Requests keep their steps, and a request waiting for someone who is away then waits for that person or the owner.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DROP FUNCTION check_finance_decider(finance_requests, text);
CREATE FUNCTION check_finance_decider(r finance_requests, decider text) RETURNS void LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF NOT r.campus_id = ANY (tenant_scope('finance.approve')) THEN RAISE EXCEPTION 'permission denied: approving' USING ERRCODE = '42501'; END IF;
  IF r.requested_by = tenant_user() OR decider IS DISTINCT FROM tenant_user() THEN RAISE EXCEPTION 'nobody approves their own request' USING ERRCODE = '23514', CONSTRAINT = 'finance_requests_two_people'; END IF;
  IF EXISTS (SELECT 1 FROM finance_approvals a WHERE a.request_id = r.id AND a.decided_by = tenant_user()) THEN RAISE EXCEPTION 'nobody approves twice' USING ERRCODE = '23514', CONSTRAINT = 'finance_same_person'; END IF;
  IF NOT may_take_step(r.steps, r.step, r.campus_id) THEN RAISE EXCEPTION 'permission denied: over the limit' USING ERRCODE = '42501'; END IF;
END $$;
CREATE OR REPLACE FUNCTION guard_finance_approval() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE r finance_requests;
BEGIN
  SELECT * INTO r FROM finance_requests WHERE id = NEW.request_id AND school_id = NEW.school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'permission denied: this request' USING ERRCODE = '42501'; END IF;
  -- The step is the one the person saw, so an approval meant for one step never lands on the next.
  IF r.status <> 'pending' OR NEW.step <> r.step THEN RAISE EXCEPTION 'already decided' USING ERRCODE = '23514', CONSTRAINT = 'finance_already_decided'; END IF;
  PERFORM check_finance_decider(r, NEW.decided_by);
  IF step_after(r.steps, r.step) >= jsonb_array_length(r.steps) THEN RAISE EXCEPTION 'the last approval is made on the request' USING ERRCODE = '23514', CONSTRAINT = 'finance_last_step'; END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION guard_finance_decision() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE me text := tenant_user(); was text := coalesce(current_setting('app.platform', true), ''); changed jsonb;
BEGIN
  IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'requested_by', 'decided_by', 'paid_by', 'ended_by') THEN RETURN NEW; END IF;
  SELECT coalesce(jsonb_object_agg(n.key, n.value), '{}') INTO changed FROM jsonb_each(to_jsonb(NEW)) n WHERE n.value IS DISTINCT FROM to_jsonb(OLD) -> n.key;
  IF OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected') AND changed - ARRAY['status', 'decided_by', 'decided_at', 'decision_note'] = '{}' THEN
    PERFORM check_finance_decider(OLD, NEW.decided_by);
    IF NEW.decided_at IS NULL THEN RAISE EXCEPTION 'when was it decided' USING ERRCODE = '23514'; END IF;
    IF NEW.status = 'approved' THEN
      IF step_after(OLD.steps, OLD.step) < jsonb_array_length(OLD.steps) THEN RAISE EXCEPTION 'another person still has to approve' USING ERRCODE = '23514', CONSTRAINT = 'finance_more_steps'; END IF;
      PERFORM set_config('app.platform', 'on', true);
      PERFORM check_finance_request(NEW);
      PERFORM set_config('app.platform', was, true);
    END IF;
  -- One step further, and only because its approval was just written down.
  ELSIF OLD.status = 'pending' AND NEW.status = 'pending' AND changed ? 'step' AND changed - 'step' = '{}' AND NEW.step = step_after(OLD.steps, OLD.step) AND NEW.step < jsonb_array_length(OLD.steps)
    AND EXISTS (SELECT 1 FROM finance_approvals a WHERE a.request_id = OLD.id AND a.step = OLD.step AND a.decided_by = me) THEN NULL;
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
DROP TRIGGER finance_requests_timing ON finance_requests;
DROP FUNCTION set_finance_timing(), standin_for(finance_requests), standin_places(text, text);
DROP TABLE approval_standins;
DROP TABLE approval_timing;
DROP FUNCTION guard_approval_standin(), person_approves_money(text, text, text), school_today(), working_days_after(date, integer), day_of(bigint);
DROP INDEX finance_requests_due, notifications_approval;
ALTER TABLE finance_requests DROP COLUMN step_days, DROP COLUMN due_on, DROP COLUMN decided_for;
ALTER TABLE finance_approvals DROP COLUMN due_on, DROP COLUMN standing_for;
DELETE FROM schema_migrations WHERE version = 32;
COMMIT;
