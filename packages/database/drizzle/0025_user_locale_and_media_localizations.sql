ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "locale" varchar(16) DEFAULT 'en' NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "media_item_localizations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "media_item_id" uuid NOT NULL REFERENCES "media_items"("id") ON DELETE CASCADE,
  "locale" varchar(16) NOT NULL,
  "title" varchar(512) NOT NULL,
  "overview" text,
  "tagline" varchar(512),
  "poster_url" text,
  "backdrop_url" text,
  "synced_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "media_item_localizations_item_locale_uidx" ON "media_item_localizations" ("media_item_id", "locale");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_item_localizations_locale_idx" ON "media_item_localizations" ("locale");
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oryven_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "media_item_localizations" TO oryven_app;
  END IF;
END
$$;
