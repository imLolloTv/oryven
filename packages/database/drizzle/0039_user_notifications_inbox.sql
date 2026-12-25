CREATE TABLE IF NOT EXISTS "user_notifications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "actor_id" uuid REFERENCES "users"("id") ON DELETE set null,
  "type" varchar(64) NOT NULL,
  "target_type" varchar(64),
  "target_id" uuid,
  "title" varchar(255) NOT NULL,
  "body" varchar(500),
  "link_path" varchar(512),
  "read_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "user_notifications_user_created_idx"
  ON "user_notifications" ("user_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "user_notifications_user_unread_idx"
  ON "user_notifications" ("user_id")
  WHERE "read_at" IS NULL;

ALTER TABLE "user_notifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_notifications" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_notifications_owner_isolation" ON "user_notifications";
CREATE POLICY "user_notifications_owner_isolation"
  ON "user_notifications"
  USING (
    current_setting('app.bypass_rls', true) = 'true'
    OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'true'
    OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  );
