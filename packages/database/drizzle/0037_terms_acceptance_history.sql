CREATE TABLE "user_terms_acceptances" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "terms_version" varchar(32) NOT NULL,
  "accepted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "user_terms_acceptances_user_version_uidx"
  ON "user_terms_acceptances" ("user_id", "terms_version");
--> statement-breakpoint
CREATE INDEX "user_terms_acceptances_user_id_idx" ON "user_terms_acceptances" ("user_id");
--> statement-breakpoint
ALTER TABLE "user_terms_acceptances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_terms_acceptances" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY user_terms_acceptances_isolation_policy ON "user_terms_acceptances"
  FOR ALL TO PUBLIC
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  );
