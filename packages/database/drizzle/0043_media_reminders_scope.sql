ALTER TABLE "media_reminders"
  ADD COLUMN IF NOT EXISTS "scope" varchar(16) NOT NULL DEFAULT 'media',
  ADD COLUMN IF NOT EXISTS "season_number" integer,
  ADD COLUMN IF NOT EXISTS "tv_episode_id" uuid REFERENCES "tv_episodes"("id") ON DELETE cascade;

CREATE INDEX IF NOT EXISTS "media_reminders_tv_episode_id_idx"
  ON "media_reminders" ("tv_episode_id");
