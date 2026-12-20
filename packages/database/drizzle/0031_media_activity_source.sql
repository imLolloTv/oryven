ALTER TABLE "media_activity" ADD COLUMN IF NOT EXISTS "source" varchar(120);
--> statement-breakpoint
UPDATE "media_activity"
SET
  "source" = trim(substring("notes" from '^Via ([^·]+)')),
  "notes" = NULLIF(trim(regexp_replace("notes", '^Via [^·]+(?: · )?', '')), '')
WHERE "source" IS NULL
  AND "notes" ~ '^Via [^·]+';
