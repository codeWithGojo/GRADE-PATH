-- Schools lose their badge, colour and menu choices. No other record is touched.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DROP TABLE school_looks;
DELETE FROM schema_migrations WHERE version = 21;
COMMIT;
