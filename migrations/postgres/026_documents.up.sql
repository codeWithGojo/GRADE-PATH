-- Document Centre: letters and certificates from a school's own templates, transcripts and fee statements.
--   * A document keeps the words and figures it was issued with. Changing a template or a record later never changes it.
--   * Nothing issued is edited or deleted. It is withdrawn, or replaced by the next version of itself, with a reason.
--   * A transcript also needs permission to see the results in it, and a statement follows the finance permissions instead.
--   * Nobody issues a document about themselves. GradePath's own staff can't read any of them.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

ALTER TABLE school_counters DROP CONSTRAINT school_counters_name_check, ADD CONSTRAINT school_counters_name_check CHECK (name IN ('invoice', 'receipt', 'admission', 'finance_request', 'journal', 'document'));
INSERT INTO permissions(key, module, area, label, sensitive, position) VALUES
  ('documents.issue', 'core', 'Documents', 'Issue letters and certificates for students, and transcripts if they can also see results', true, 86),
  ('documents.staff', 'core', 'Documents', 'Issue letters and certificates for staff whose records they can see', true, 87),
  ('documents.manage', 'core', 'Documents', 'Write the templates for letters and certificates', false, 88);
INSERT INTO role_permissions(role_id, permission) SELECT r, p FROM unnest(ARRAY['owner', 'principal', 'administrator']) r, unnest(ARRAY['documents.issue', 'documents.staff', 'documents.manage']) p;
INSERT INTO role_permissions(role_id, permission) VALUES ('vice_principal', 'documents.issue'), ('registrar', 'documents.issue');

CREATE TABLE document_templates (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  about text NOT NULL CHECK (about IN ('student', 'staff')),
  kind text NOT NULL CHECK (kind IN ('letter', 'certificate')),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at bigint NOT NULL,
  UNIQUE (school_id, id)
);
CREATE UNIQUE INDEX document_templates_name ON document_templates(school_id, about, lower(name)) WHERE status = 'active';

-- Every wording a template has ever had.
CREATE TABLE document_template_versions (
  template_id text NOT NULL,
  school_id text NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  for_whom text NOT NULL CHECK (for_whom IN ('any', 'current', 'graduated', 'left')),  -- so a letter can't say something untrue about where they are
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
  body text NOT NULL CHECK (length(body) BETWEEN 10 AND 6000),
  signer_name text NOT NULL DEFAULT '' CHECK (length(signer_name) <= 80),
  signer_title text NOT NULL DEFAULT '' CHECK (length(signer_title) <= 80),
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  PRIMARY KEY (template_id, version),
  FOREIGN KEY (school_id, template_id) REFERENCES document_templates(school_id, id)
);

CREATE TABLE documents (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  number text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  kind text NOT NULL CHECK (kind IN ('letter', 'certificate', 'transcript', 'statement')),
  about text NOT NULL CHECK (about IN ('student', 'staff')),
  student_id text,
  user_id text REFERENCES users(id) ON DELETE SET NULL,
  recipient text NOT NULL CHECK (length(recipient) BETWEEN 1 AND 120),  -- their name as it was
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
  template_id text,
  template_version integer,
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object' AND length(content::text) <= 400000),
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'withdrawn', 'replaced')),
  shared boolean NOT NULL DEFAULT false,  -- the person it is about, and a student's guardians, can open it
  replaces text UNIQUE REFERENCES documents(id),
  issued_by text REFERENCES users(id) ON DELETE SET NULL,
  issued_at bigint NOT NULL,
  ended_by text REFERENCES users(id) ON DELETE SET NULL,
  ended_at bigint,
  ended_reason text NOT NULL DEFAULT '' CHECK (length(ended_reason) <= 300),
  UNIQUE (school_id, number, version),
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id),
  FOREIGN KEY (template_id, template_version) REFERENCES document_template_versions(template_id, version),
  CONSTRAINT documents_about CHECK ((about = 'student') = (student_id IS NOT NULL) AND (about = 'staff' OR user_id IS NULL) AND (about = 'student' OR kind IN ('letter', 'certificate'))),
  CONSTRAINT documents_template CHECK ((kind IN ('letter', 'certificate')) = (template_id IS NOT NULL) AND (template_id IS NULL) = (template_version IS NULL)),
  CONSTRAINT documents_version CHECK ((version = 1) = (replaces IS NULL)),
  CONSTRAINT documents_ended CHECK ((status = 'issued') = (ended_at IS NULL) AND (status = 'issued' OR length(ended_reason) >= 3))
);
CREATE INDEX documents_newest ON documents(school_id, issued_at DESC, id DESC);
CREATE INDEX documents_student ON documents(student_id, issued_at DESC) WHERE student_id IS NOT NULL;
CREATE INDEX documents_user ON documents(user_id, issued_at DESC) WHERE user_id IS NOT NULL;

-- May this person read (or, writing, issue and end) a document of this kind about this student or member of staff?
CREATE FUNCTION may_document(k text, sid text, uid text, writing boolean) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT NOT tenant_platform() AND CASE
    WHEN sid IS NULL THEN EXISTS (SELECT 1 FROM school_memberships m LEFT JOIN staff_profiles p ON p.school_id = m.school_id AND p.user_id = m.user_id
      WHERE m.school_id = tenant_school() AND m.user_id = uid AND m.role IN ('owner', 'admin', 'teacher')
        AND tenant_covers('documents.staff', p.campus_id, p.department_id) AND tenant_covers('staff.view', p.campus_id, p.department_id))
    WHEN k = 'statement' THEN tenant_covers(CASE WHEN writing THEN 'finance.invoice' ELSE 'finance.view' END, student_campus(sid), NULL)
    ELSE tenant_covers('documents.issue', student_campus(sid), NULL) AND (k <> 'transcript' OR tenant_covers('results.view', student_campus(sid), NULL)) END
$$;

CREATE FUNCTION guard_document() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE old_one documents;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status <> 'issued' AND (NEW.status, NEW.shared, NEW.ended_at, NEW.ended_reason) IS DISTINCT FROM (OLD.status, OLD.shared, OLD.ended_at, OLD.ended_reason) THEN
      RAISE EXCEPTION 'this document has ended' USING ERRCODE = '23514', CONSTRAINT = 'documents_over';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status <> 'issued' THEN RAISE EXCEPTION 'a document starts as issued' USING ERRCODE = '23514', CONSTRAINT = 'documents_over'; END IF;
  IF NEW.template_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM document_templates t WHERE t.id = NEW.template_id AND t.school_id = NEW.school_id AND t.kind = NEW.kind AND t.about = NEW.about) THEN
    RAISE EXCEPTION 'wrong template' USING ERRCODE = '23514', CONSTRAINT = 'documents_template';
  END IF;
  IF NEW.replaces IS NOT NULL THEN
    SELECT * INTO old_one FROM documents WHERE id = NEW.replaces;
    IF old_one.id IS NULL OR old_one.status <> 'replaced' OR (old_one.school_id, old_one.number, old_one.version + 1, old_one.kind, old_one.about) IS DISTINCT FROM (NEW.school_id, NEW.number, NEW.version, NEW.kind, NEW.about)
      OR (old_one.student_id, old_one.user_id) IS DISTINCT FROM (NEW.student_id, NEW.user_id) THEN
      RAISE EXCEPTION 'not the next version of that document' USING ERRCODE = '23514', CONSTRAINT = 'documents_version';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER documents_guard BEFORE INSERT OR UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION guard_document();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['document_templates', 'document_template_versions', 'documents'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE UPDATE, DELETE ON %I FROM gradepath_app', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['document_templates', 'document_template_versions'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (school_id = tenant_school() AND (SELECT NOT tenant_platform() AND tenant_can(''documents.issue'', ''documents.staff'', ''documents.manage'')))', t || '_read', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK (school_id = tenant_school() AND (SELECT NOT tenant_platform() AND tenant_wide(''documents.manage'')))', t || '_insert', t);
  END LOOP;
END $$;
GRANT UPDATE (name, status, version) ON document_templates TO gradepath_app;
CREATE POLICY document_templates_update ON document_templates FOR UPDATE USING (school_id = tenant_school() AND (SELECT NOT tenant_platform() AND tenant_wide('documents.manage'))) WITH CHECK (school_id = tenant_school());

GRANT UPDATE (status, shared, ended_by, ended_at, ended_reason) ON documents TO gradepath_app;
-- The CASE answers once for people trusted across the whole school, so a long list doesn't ask about every row.
CREATE POLICY documents_read ON documents FOR SELECT USING (school_id = tenant_school() AND (SELECT NOT tenant_platform()) AND (
  CASE WHEN student_id IS NULL THEN (SELECT tenant_wide('documents.staff') AND tenant_wide('staff.view'))
    WHEN kind = 'statement' THEN (SELECT tenant_wide('finance.view'))
    WHEN kind = 'transcript' THEN (SELECT tenant_wide('documents.issue') AND tenant_wide('results.view'))
    ELSE (SELECT tenant_wide('documents.issue')) END
  OR (shared AND status = 'issued' AND ((student_id IS NOT NULL AND is_linked_student(student_id)) OR (student_id IS NULL AND user_id = tenant_user() AND tenant_has_role(ARRAY['owner', 'admin', 'teacher']))))
  OR may_document(kind, student_id, user_id, false)));
CREATE POLICY documents_insert ON documents FOR INSERT WITH CHECK (school_id = tenant_school() AND issued_by = tenant_user() AND ended_by IS NULL AND user_id IS DISTINCT FROM tenant_user()
  AND NOT EXISTS (SELECT 1 FROM students s WHERE s.id = student_id AND s.user_id = tenant_user()) AND may_document(kind, student_id, user_id, true));
CREATE POLICY documents_update ON documents FOR UPDATE USING (school_id = tenant_school() AND may_document(kind, student_id, user_id, true))
  WITH CHECK (school_id = tenant_school() AND (ended_by IS NULL OR ended_by = tenant_user()) AND user_id IS DISTINCT FROM tenant_user());

INSERT INTO schema_migrations(version) VALUES (26);
COMMIT;
