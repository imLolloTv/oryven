ALTER TABLE "media_reminders"
  ADD COLUMN IF NOT EXISTS "offset_days" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "notify_time" varchar(5) NOT NULL DEFAULT '09:00';

CREATE TABLE IF NOT EXISTS "media_reminder_deliveries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "reminder_id" uuid NOT NULL REFERENCES "media_reminders"("id") ON DELETE cascade,
  "tv_episode_id" uuid REFERENCES "tv_episodes"("id") ON DELETE cascade,
  "delivery_key" varchar(64) NOT NULL,
  "delivered_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "media_reminder_deliveries_unique_idx"
  ON "media_reminder_deliveries" ("reminder_id", "delivery_key");
