CREATE TABLE IF NOT EXISTS "user_tv_ignores" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "media_item_id" uuid NOT NULL REFERENCES "media_items"("id") ON DELETE cascade,
  "season_number" integer NOT NULL CHECK ("season_number" >= 0),
  "tv_episode_id" uuid REFERENCES "tv_episodes"("id") ON DELETE cascade,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "user_tv_ignores_user_media_idx"
  ON "user_tv_ignores" ("user_id", "media_item_id");

CREATE UNIQUE INDEX IF NOT EXISTS "user_tv_ignores_season_uidx"
  ON "user_tv_ignores" ("user_id", "media_item_id", "season_number")
  WHERE "tv_episode_id" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "user_tv_ignores_episode_uidx"
  ON "user_tv_ignores" ("user_id", "tv_episode_id")
  WHERE "tv_episode_id" IS NOT NULL;

ALTER TABLE "user_tv_ignores" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_tv_ignores" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_tv_ignores_owner_isolation" ON "user_tv_ignores";
CREATE POLICY "user_tv_ignores_owner_isolation"
  ON "user_tv_ignores"
  USING (
    current_setting('app.bypass_rls', true) = 'true'
    OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'true'
    OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  );
