CREATE TABLE IF NOT EXISTS "tv_episode_localizations" (
  "tv_episode_id" uuid NOT NULL REFERENCES "tv_episodes"("id") ON DELETE CASCADE,
  "locale" varchar(16) NOT NULL,
  "name" varchar(512) NOT NULL,
  "overview" text,
  "synced_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("tv_episode_id", "locale")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tv_episode_localizations_locale_idx" ON "tv_episode_localizations" ("locale");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_playback_progress" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "media_item_id" uuid NOT NULL REFERENCES "media_items"("id") ON DELETE CASCADE,
  "tv_episode_id" uuid REFERENCES "tv_episodes"("id") ON DELETE CASCADE,
  "position_seconds" integer DEFAULT 0 NOT NULL CHECK ("position_seconds" >= 0),
  "duration_seconds" integer,
  "progress_percent" integer DEFAULT 0 NOT NULL CHECK ("progress_percent" >= 0 AND "progress_percent" <= 100),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_playback_progress_user_media_ep_uidx"
  ON "user_playback_progress" ("user_id", "media_item_id", COALESCE("tv_episode_id", '00000000-0000-0000-0000-000000000000'::uuid));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_playback_progress_user_updated_idx" ON "user_playback_progress" ("user_id", "updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_playback_progress_user_media_idx" ON "user_playback_progress" ("user_id", "media_item_id");
--> statement-breakpoint
ALTER TABLE "user_playback_progress" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "user_playback_progress" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "user_playback_progress_isolation" ON "user_playback_progress"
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
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "tv_episode_localizations", "user_playback_progress" TO oryven_app;
  END IF;
END
$$;
