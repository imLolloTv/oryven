-- Custom migration: Least-privilege runtime role grants and idempotent instance_state initialization

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oryven_app') THEN
    CREATE ROLE oryven_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  ELSE
    ALTER ROLE oryven_app WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO oryven_app;
REVOKE CREATE ON SCHEMA public FROM oryven_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO oryven_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO oryven_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO oryven_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO oryven_app;

-- Seed singleton instance_state row (backward-compatible with existing upgraded databases)
INSERT INTO "instance_state" ("id", "status", "initialized_at")
SELECT
  1,
  CASE WHEN EXISTS (SELECT 1 FROM "users") THEN 'INITIALIZED'::"installation_status" ELSE 'UNINITIALIZED'::"installation_status" END,
  CASE WHEN EXISTS (SELECT 1 FROM "users") THEN NOW() ELSE NULL END
ON CONFLICT ("id") DO NOTHING;
