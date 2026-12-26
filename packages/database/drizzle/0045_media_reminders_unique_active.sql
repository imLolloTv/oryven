-- Remove older duplicate active reminders per (user_id, media_item_id), keeping the most recently updated one
DELETE FROM "media_reminders" a
USING "media_reminders" b
WHERE a."user_id" = b."user_id"
  AND a."media_item_id" = b."media_item_id"
  AND a."status" IN ('upcoming', 'needs_scheduling')
  AND b."status" IN ('upcoming', 'needs_scheduling')
  AND (
    a."updated_at" < b."updated_at"
    OR (a."updated_at" = b."updated_at" AND a."id" < b."id")
  );

CREATE UNIQUE INDEX IF NOT EXISTS "media_reminders_unique_active_per_media_idx"
  ON "media_reminders" ("user_id", "media_item_id")
  WHERE "status" IN ('upcoming', 'needs_scheduling');
