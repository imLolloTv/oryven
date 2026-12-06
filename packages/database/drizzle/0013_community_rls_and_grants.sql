-- Custom migration: Grant runtime DML on all M5 community tables to oryven_app and enforce RLS on user_mutes

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO oryven_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO oryven_app;

ALTER TABLE "user_mutes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_mutes" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_mutes_isolation_policy ON "user_mutes";
CREATE POLICY user_mutes_isolation_policy ON "user_mutes"
  FOR ALL
  TO PUBLIC
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR muter_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR muter_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  );
