CREATE TABLE IF NOT EXISTS "plugin_kv_storage" (
  "plugin_id" varchar(64) NOT NULL REFERENCES "installed_plugins"("id") ON DELETE CASCADE,
  "scope_key" varchar(128) DEFAULT 'global' NOT NULL,
  "key" varchar(128) NOT NULL,
  "value_json" jsonb NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("plugin_id", "scope_key", "key")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "plugin_kv_storage_plugin_scope_idx" ON "plugin_kv_storage" ("plugin_id", "scope_key");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "instance_update_settings" (
  "id" integer PRIMARY KEY DEFAULT 1 NOT NULL CHECK ("id" = 1),
  "channel" varchar(16) DEFAULT 'stable' NOT NULL,
  "auto_update_enabled" boolean DEFAULT false NOT NULL,
  "auto_update_window_start" integer DEFAULT 3 NOT NULL,
  "auto_update_window_end" integer DEFAULT 5 NOT NULL,
  "check_interval_hours" integer DEFAULT 24 NOT NULL,
  "last_checked_at" timestamp with time zone,
  "latest_version" varchar(64),
  "latest_release_url" varchar(512),
  "latest_release_notes" text,
  "latest_published_at" timestamp with time zone,
  "latest_is_breaking" boolean DEFAULT false NOT NULL,
  "cached_releases_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "last_auto_update_at" timestamp with time zone,
  "last_auto_update_status" varchar(32),
  "last_auto_update_message" text,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oryven_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "plugin_kv_storage" TO oryven_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "instance_update_settings" TO oryven_app;
  END IF;
END
$$;
