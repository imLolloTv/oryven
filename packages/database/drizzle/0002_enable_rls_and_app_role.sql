-- Custom migration: Enable PostgreSQL Row Level Security (defense-in-depth) and non-superuser app role

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oryven_app') THEN
    CREATE ROLE oryven_app NOLOGIN;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO oryven_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO oryven_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO oryven_app;

-- Enable & force RLS on personal library entries
ALTER TABLE "user_media" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_media" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_media_isolation_policy ON "user_media";
CREATE POLICY user_media_isolation_policy ON "user_media"
  FOR ALL
  TO PUBLIC
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  );

-- Enable & force RLS on user sessions
ALTER TABLE "user_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_sessions" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_sessions_isolation_policy ON "user_sessions";
CREATE POLICY user_sessions_isolation_policy ON "user_sessions"
  FOR ALL
  TO PUBLIC
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  );
