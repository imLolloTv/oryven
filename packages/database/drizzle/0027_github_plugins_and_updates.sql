CREATE TABLE IF NOT EXISTS "instance_github_settings" (
  "id" integer PRIMARY KEY DEFAULT 1 NOT NULL CHECK ("id" = 1),
  "oauth_client_id" varchar(256),
  "oauth_client_secret" varchar(1024),
  "auth_type" varchar(16) DEFAULT 'none' NOT NULL,
  "access_token" varchar(1024),
  "account_login" varchar(128),
  "account_avatar_url" varchar(512),
  "connected_at" timestamp with time zone,
  "update_check_interval_hours" integer DEFAULT 6 NOT NULL,
  "last_update_check_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oryven_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "instance_github_settings" TO oryven_app;
  END IF;
END
$$;
