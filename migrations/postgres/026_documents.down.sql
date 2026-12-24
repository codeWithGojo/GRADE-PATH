-- Undoes 026. Every issued document and template is deleted, so back up first. Student, result and money records are untouched.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);
DROP TABLE documents, document_template_versions, document_templates;
DROP FUNCTION guard_document();
DROP FUNCTION may_document(text, text, text, boolean);
DELETE FROM school_counters WHERE name = 'document';
ALTER TABLE school_counters DROP CONSTRAINT school_counters_name_check, ADD CONSTRAINT school_counters_name_check CHECK (name IN ('invoice', 'receipt', 'admission', 'finance_request', 'journal'));
DELETE FROM role_permissions WHERE permission IN ('documents.issue', 'documents.staff', 'documents.manage');
DELETE FROM permissions WHERE key IN ('documents.issue', 'documents.staff', 'documents.manage');
DELETE FROM schema_migrations WHERE version = 26;
COMMIT;
