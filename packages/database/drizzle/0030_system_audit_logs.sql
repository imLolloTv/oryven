CREATE TABLE IF NOT EXISTS "system_audit_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "log_type" varchar(16) DEFAULT 'audit' NOT NULL,
  "category" varchar(32) NOT NULL,
  "action" varchar(80) NOT NULL,
  "severity" varchar(16) DEFAULT 'info' NOT NULL,
  "actor_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "actor_username" varchar(64),
  "target_type" varchar(48),
  "target_id" varchar(128),
  "message" text NOT NULL,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "ip_address" varchar(64),
  "request_id" varchar(64),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "system_audit_logs_created_at_idx" ON "system_audit_logs" ("created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "system_audit_logs_type_created_idx" ON "system_audit_logs" ("log_type", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "system_audit_logs_category_created_idx" ON "system_audit_logs" ("category", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "system_audit_logs_severity_created_idx" ON "system_audit_logs" ("severity", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "system_audit_logs_actor_created_idx" ON "system_audit_logs" ("actor_user_id", "created_at" DESC);
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oryven_app') THEN
    GRANT SELECT, INSERT, DELETE ON TABLE "system_audit_logs" TO oryven_app;
  END IF;
END
$$;
