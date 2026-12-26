-- An account that can only read, for the daily copy. Run once as the database owner, after choosing a long random password of your own.
-- BYPASSRLS lets it read every school's rows, which a full copy needs. It can't change anything.
CREATE ROLE gradepath_backup LOGIN BYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD 'CHANGE-THIS';
GRANT USAGE ON SCHEMA gradepath TO gradepath_backup;
GRANT SELECT ON ALL TABLES IN SCHEMA gradepath TO gradepath_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA gradepath TO gradepath_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA gradepath GRANT SELECT ON TABLES TO gradepath_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA gradepath GRANT SELECT ON SEQUENCES TO gradepath_backup;
