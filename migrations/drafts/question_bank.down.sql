BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DROP TABLE IF EXISTS questions;
DROP TABLE IF EXISTS passages;
-- DELETE FROM schema_migrations WHERE version = <number>;
COMMIT;
