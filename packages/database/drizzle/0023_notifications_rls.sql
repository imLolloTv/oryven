-- Grant runtime DML and enforce forced PostgreSQL RLS on notification_channels & media_reminders

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "notification_channels" TO oryven_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "media_reminders" TO oryven_app;

ALTER TABLE "notification_channels" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_channels" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notification_channels_isolation_policy ON "notification_channels";
CREATE POLICY notification_channels_isolation_policy ON "notification_channels"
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

ALTER TABLE "media_reminders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "media_reminders" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS media_reminders_isolation_policy ON "media_reminders";
CREATE POLICY media_reminders_isolation_policy ON "media_reminders"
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
