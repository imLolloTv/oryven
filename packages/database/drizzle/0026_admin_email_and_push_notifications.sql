CREATE TABLE IF NOT EXISTS "instance_email_settings" (
  "id" integer PRIMARY KEY DEFAULT 1 NOT NULL CHECK ("id" = 1),
  "enabled" boolean DEFAULT false NOT NULL,
  "provider" varchar(32) DEFAULT 'disabled' NOT NULL,
  "from_address" varchar(320),
  "from_name" varchar(128) DEFAULT 'Oryven' NOT NULL,
  "smtp_host" varchar(255),
  "smtp_port" integer DEFAULT 587 NOT NULL,
  "smtp_secure" boolean DEFAULT false NOT NULL,
  "smtp_user" varchar(320),
  "smtp_password" varchar(1024),
  "relay_url" varchar(2048),
  "relay_api_key" varchar(1024),
  "last_test_status" varchar(64),
  "last_tested_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "auth_action_tokens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "purpose" varchar(32) NOT NULL,
  "token_hash" varchar(64) NOT NULL UNIQUE,
  "expires_at" timestamp with time zone NOT NULL,
  "consumed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auth_action_tokens_user_purpose_idx" ON "auth_action_tokens" ("user_id", "purpose");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auth_action_tokens_expires_idx" ON "auth_action_tokens" ("expires_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "instance_notification_channels" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" varchar(128) NOT NULL,
  "provider" varchar(32) NOT NULL,
  "config_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "last_test_status" varchar(32),
  "last_tested_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "instance_notification_channels_provider_idx" ON "instance_notification_channels" ("provider");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_push_subscriptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "endpoint" varchar(2048) NOT NULL,
  "p256dh" varchar(512) NOT NULL,
  "auth" varchar(256) NOT NULL,
  "user_agent" varchar(512),
  "is_active" boolean DEFAULT true NOT NULL,
  "last_success_at" timestamp with time zone,
  "last_error" varchar(500),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_push_subscriptions_user_id_idx" ON "user_push_subscriptions" ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_notification_preferences" (
  "user_id" uuid PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "web_push_enabled" boolean DEFAULT true NOT NULL,
  "enabled_channel_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "notify_new_episodes" boolean DEFAULT true NOT NULL,
  "notify_reminders" boolean DEFAULT true NOT NULL,
  "notify_community" boolean DEFAULT true NOT NULL,
  "notify_system" boolean DEFAULT true NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_push_subscriptions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "user_push_subscriptions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "user_push_subscriptions_isolation" ON "user_push_subscriptions"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR user_id::text = current_setting('app.current_user_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR user_id::text = current_setting('app.current_user_id', true)
  );
--> statement-breakpoint
ALTER TABLE "user_notification_preferences" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "user_notification_preferences" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "user_notification_preferences_isolation" ON "user_notification_preferences"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR user_id::text = current_setting('app.current_user_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR user_id::text = current_setting('app.current_user_id', true)
  );
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oryven_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "instance_email_settings", "auth_action_tokens", "instance_notification_channels", "user_push_subscriptions", "user_notification_preferences" TO oryven_app;
  END IF;
END
$$;
