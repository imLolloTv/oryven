CREATE INDEX IF NOT EXISTS "user_media_user_updated_id_idx"
  ON "user_media" ("user_id", "updated_at" DESC, "id");

CREATE INDEX IF NOT EXISTS "media_activity_user_watched_created_idx"
  ON "media_activity" ("user_id", "watched_at" DESC NULLS LAST, "created_at" DESC);

CREATE INDEX IF NOT EXISTS "reviews_visible_created_idx"
  ON "reviews" ("created_at" DESC)
  WHERE "is_hidden" = false;

CREATE INDEX IF NOT EXISTS "reviews_visible_updated_idx"
  ON "reviews" ("updated_at" DESC)
  WHERE "is_hidden" = false;
