ALTER TABLE "user_notifications"
  ADD COLUMN IF NOT EXISTS "title_params" jsonb;
