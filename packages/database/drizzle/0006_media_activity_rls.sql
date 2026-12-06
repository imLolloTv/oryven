-- Custom migration: Enable & force PostgreSQL RLS on media_activity and grant runtime DML to oryven_app

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO oryven_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO oryven_app;

ALTER TABLE "media_activity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "media_activity" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS media_activity_isolation_policy ON "media_activity";
CREATE POLICY media_activity_isolation_policy ON "media_activity"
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
