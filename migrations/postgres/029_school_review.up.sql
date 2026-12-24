-- An "under review" step between a new school waiting and GradePath's answer. docs/SUPER_ADMIN.md.
-- Additive. Only GradePath's own staff can start, move or end a review.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

ALTER TABLE schools ADD COLUMN checking_by text REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN checking_at bigint;
ALTER TABLE schools DROP CONSTRAINT schools_status_check;
ALTER TABLE schools ADD CONSTRAINT schools_status_check CHECK (status IN ('pending', 'reviewing', 'active', 'rejected', 'suspended', 'closed')),
  ADD CONSTRAINT schools_checking_check CHECK ((status = 'reviewing') = (checking_at IS NOT NULL) AND (checking_by IS NULL OR status = 'reviewing'));

-- As in 019, and an owner can't touch the review either. (Deleting the reviewer's account may still clear their name.)
CREATE OR REPLACE FUNCTION guard_school_status() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF tenant_platform() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF tenant_user() IS NOT NULL THEN
      NEW.status := CASE WHEN coalesce((SELECT s.value = 'true'::jsonb FROM platform_settings s WHERE s.key = 'schools.approval'), true) THEN 'pending' ELSE 'active' END;
      NEW.submitted_at := NEW.created_at;
      NEW.checking_by := NULL; NEW.checking_at := NULL;
    END IF;
    NEW.reviewed_at := NULL; NEW.reviewed_by := NULL; NEW.review_note := '';
    RETURN NEW;
  END IF;
  IF (NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status = 'rejected' AND NEW.status = 'pending' AND tenant_has_role(ARRAY['owner'])))
    OR NEW.review_note IS DISTINCT FROM OLD.review_note OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
    OR (NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by AND NEW.reviewed_by IS NOT NULL)
    OR NEW.checking_at IS DISTINCT FROM OLD.checking_at OR (NEW.checking_by IS DISTINCT FROM OLD.checking_by AND NEW.checking_by IS NOT NULL) THEN
    RAISE EXCEPTION 'Only GradePath can change a school''s status' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

INSERT INTO schema_migrations(version) VALUES (29);
COMMIT;
