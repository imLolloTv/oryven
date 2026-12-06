-- Custom migration: Grant runtime DML on M6 plugin/import tables to oryven_app and enforce RLS on import_jobs & import_errors

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO oryven_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO oryven_app;

ALTER TABLE "import_jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_jobs" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS import_jobs_isolation_policy ON "import_jobs";
CREATE POLICY import_jobs_isolation_policy ON "import_jobs"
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

ALTER TABLE "import_errors" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_errors" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS import_errors_isolation_policy ON "import_errors";
CREATE POLICY import_errors_isolation_policy ON "import_errors"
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
