CREATE TABLE "user_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" varchar(128) NOT NULL,
	"metric" varchar(32) NOT NULL,
	"period" varchar(16) NOT NULL,
	"target_value" integer NOT NULL,
	"period_year" integer NOT NULL,
	"period_month" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "registration_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"label" varchar(128),
	"created_by_user_id" uuid,
	"max_uses" integer DEFAULT 1 NOT NULL,
	"use_count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registration_invites_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "instance_state" ADD COLUMN "registration_mode" varchar(32);--> statement-breakpoint
ALTER TABLE "oidc_auth_states" ADD COLUMN "invite_token_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "approval_status" varchar(32) DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_goals" ADD CONSTRAINT "user_goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registration_invites" ADD CONSTRAINT "registration_invites_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_goals_user_period_idx" ON "user_goals" USING btree ("user_id","period_year");--> statement-breakpoint
CREATE INDEX "registration_invites_created_idx" ON "registration_invites" USING btree ("created_at");