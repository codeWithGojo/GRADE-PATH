-- An invite can carry the person's staff record (from a staff list), so it is filled in when they join. docs/IMPORT_EXPORT.md.
-- Additive. The person who joins can only save exactly what the school wrote, for themselves, with the invite they hold.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

ALTER TABLE school_invites ADD COLUMN details jsonb NOT NULL DEFAULT '{}';
ALTER TABLE school_invites ADD CONSTRAINT school_invites_details CHECK (jsonb_typeof(details) = 'object' AND length(details::text) <= 1000
  AND details - ARRAY['full_name', 'staff_no', 'job_title', 'phone', 'qualification', 'started_on'] = '{}'::jsonb);

-- Invites now hold phone numbers, so only people who manage staff there, and the person invited, can read one.
CREATE POLICY school_invites_read ON school_invites AS RESTRICTIVE FOR SELECT USING (tenant_platform() OR token_hash = credential_hash() OR held_covers('staff.manage', campus_id, department_id));

-- The staff number may be left out: someone else may have been given it since the invite was made.
CREATE FUNCTION my_invite_record(p staff_profiles) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT p.user_id = tenant_user() AND p.employment_status = 'active' AND p.duties = '{}' AND EXISTS (SELECT 1 FROM school_invites i
    WHERE i.school_id = p.school_id AND i.school_id = tenant_school() AND i.accepted_by = tenant_user() AND i.token_hash = credential_hash() AND i.revoked_at IS NULL AND i.details <> '{}'
      AND p.full_name = coalesce(i.details ->> 'full_name', '') AND p.staff_no IN ('', coalesce(i.details ->> 'staff_no', '')) AND p.job_title = coalesce(i.details ->> 'job_title', '')
      AND p.phone = coalesce(i.details ->> 'phone', '') AND p.qualification = coalesce(i.details ->> 'qualification', '') AND p.started_on IS NOT DISTINCT FROM (i.details ->> 'started_on')::date
      AND p.campus_id IS NOT DISTINCT FROM i.campus_id AND p.department_id IS NOT DISTINCT FROM i.department_id)
$$;
ALTER POLICY staff_profiles_role_insert ON staff_profiles WITH CHECK (tenant_platform() OR (held_covers('staff.manage', campus_id, department_id) AND (NOT is_owner(user_id) OR user_id = tenant_user())) OR my_invite_record(staff_profiles));

INSERT INTO schema_migrations(version) VALUES (27);
COMMIT;
