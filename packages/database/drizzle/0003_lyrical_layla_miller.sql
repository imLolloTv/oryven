CREATE TYPE "public"."installation_status" AS ENUM('UNINITIALIZED', 'INITIALIZED');--> statement-breakpoint
CREATE TABLE "instance_state" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"status" "installation_status" DEFAULT 'UNINITIALIZED' NOT NULL,
	"setup_token_hash" varchar(64),
	"initialized_at" timestamp with time zone,
	"initialized_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "instance_state_singleton_chk" CHECK ("instance_state"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "oidc_auth_states" ADD COLUMN "purpose" varchar(32) DEFAULT 'login' NOT NULL;--> statement-breakpoint
ALTER TABLE "oidc_auth_states" ADD COLUMN "setup_token_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "instance_state" ADD CONSTRAINT "instance_state_initialized_by_user_id_users_id_fk" FOREIGN KEY ("initialized_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;