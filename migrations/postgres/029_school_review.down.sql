-- Undoes 029. A school under review goes back to waiting; no school is lost, opened or refused.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);
UPDATE schools SET status = 'pending', checking_by = NULL, checking_at = NULL WHERE status = 'reviewing';
ALTER TABLE schools DROP CONSTRAINT schools_checking_check, DROP CONSTRAINT schools_status_check;
CREATE OR REPLACE FUNCTION guard_school_status() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF tenant_platform() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF tenant_user() IS NOT NULL THEN
      NEW.status := CASE WHEN coalesce((SELECT s.value = 'true'::jsonb FROM platform_settings s WHERE s.key = 'schools.approval'), true) THEN 'pending' ELSE 'active' END;
      NEW.submitted_at := NEW.created_at;
    END IF;
    NEW.reviewed_at := NULL; NEW.reviewed_by := NULL; NEW.review_note := '';
    RETURN NEW;
  END IF;
  IF (NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status = 'rejected' AND NEW.status = 'pending' AND tenant_has_role(ARRAY['owner'])))
    OR NEW.review_note IS DISTINCT FROM OLD.review_note OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
    OR (NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by AND NEW.reviewed_by IS NOT NULL) THEN
    RAISE EXCEPTION 'Only GradePath can change a school''s status' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
ALTER TABLE schools DROP COLUMN checking_by, DROP COLUMN checking_at;
ALTER TABLE schools ADD CONSTRAINT schools_status_check CHECK (status IN ('pending', 'active', 'rejected', 'suspended', 'closed'));
DELETE FROM schema_migrations WHERE version = 29;
COMMIT;
