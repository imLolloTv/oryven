ALTER TABLE "instance_github_settings"
  ADD COLUMN IF NOT EXISTS "refresh_token" varchar(1024),
  ADD COLUMN IF NOT EXISTS "access_token_expires_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "refresh_token_expires_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "token_status" varchar(24) DEFAULT 'valid' NOT NULL,
  ADD COLUMN IF NOT EXISTS "token_error" text;
--> statement-breakpoint
ALTER TABLE "media_activity"
  ADD COLUMN IF NOT EXISTS "watched_time_known" boolean DEFAULT true NOT NULL;
