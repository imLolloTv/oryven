ALTER TABLE "instance_state" ADD COLUMN IF NOT EXISTS "default_locale" varchar(16) DEFAULT 'en' NOT NULL;
