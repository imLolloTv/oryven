ALTER TABLE "instance_state" ADD COLUMN IF NOT EXISTS "seasonal_decorations_enabled" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "seasonal_decorations_enabled" boolean DEFAULT true NOT NULL;
