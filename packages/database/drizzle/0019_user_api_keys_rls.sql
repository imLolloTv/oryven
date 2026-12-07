-- Custom migration: Grant runtime DML on user_api_keys to oryven_app and enforce forced PostgreSQL RLS

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "user_api_keys" TO oryven_app;

ALTER TABLE "user_api_keys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_api_keys" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_api_keys_isolation_policy ON "user_api_keys";
CREATE POLICY user_api_keys_isolation_policy ON "user_api_keys"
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
