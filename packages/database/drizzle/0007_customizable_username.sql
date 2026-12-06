-- Custom migration: Support user-chosen usernames with onboarding confirmation and case-insensitive uniqueness.
-- Existing accounts default to username_confirmed = true for seamless backward compatibility.

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "username_confirmed" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_username_lower_uidx"
  ON "users" (LOWER("username"));
