-- Custom migration: Enable & force PostgreSQL RLS on user_goals and grant runtime DML on all M4 tables to oryven_app

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO oryven_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO oryven_app;

ALTER TABLE "user_goals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_goals" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_goals_isolation_policy ON "user_goals";
CREATE POLICY user_goals_isolation_policy ON "user_goals"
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
