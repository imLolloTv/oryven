ALTER TABLE "user_privacy_settings" ALTER COLUMN "library_visibility" SET DEFAULT 'followers';--> statement-breakpoint
ALTER TABLE "user_privacy_settings" ALTER COLUMN "activity_visibility" SET DEFAULT 'community';--> statement-breakpoint
ALTER TABLE "user_privacy_settings" ALTER COLUMN "reviews_visibility" SET DEFAULT 'community';--> statement-breakpoint
ALTER TABLE "user_privacy_settings" ALTER COLUMN "lists_visibility" SET DEFAULT 'friends';