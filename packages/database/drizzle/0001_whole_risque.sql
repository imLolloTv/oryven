CREATE TABLE "media_external_ids" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"media_item_id" uuid NOT NULL,
	"provider" varchar(64) NOT NULL,
	"namespace" varchar(64) DEFAULT 'default' NOT NULL,
	"external_id" varchar(255) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"media_type" "media_type" NOT NULL,
	"title" varchar(512) NOT NULL,
	"original_title" varchar(512),
	"overview" text,
	"release_date" varchar(32),
	"poster_url" text,
	"backdrop_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "movie_details" (
	"media_item_id" uuid PRIMARY KEY NOT NULL,
	"runtime_minutes" integer,
	"tagline" varchar(512),
	"status" varchar(64),
	"imdb_id" varchar(32),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_media" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"media_item_id" uuid NOT NULL,
	"status" "library_status" DEFAULT 'planned' NOT NULL,
	"in_watchlist" boolean DEFAULT false NOT NULL,
	"rating" numeric(3, 1),
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_media_rating_range_chk" CHECK ("user_media"."rating" IS NULL OR ("user_media"."rating" >= 0 AND "user_media"."rating" <= 10))
);
--> statement-breakpoint
CREATE TABLE "oidc_auth_states" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"state" varchar(128) NOT NULL,
	"nonce" varchar(128) NOT NULL,
	"code_verifier" varchar(128) NOT NULL,
	"redirect_to" varchar(512),
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oidc_auth_states_state_unique" UNIQUE("state")
);
--> statement-breakpoint
CREATE TABLE "user_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"user_agent" varchar(512),
	"ip_address" varchar(64),
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "media_external_ids" ADD CONSTRAINT "media_external_ids_media_item_id_media_items_id_fk" FOREIGN KEY ("media_item_id") REFERENCES "public"."media_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movie_details" ADD CONSTRAINT "movie_details_media_item_id_media_items_id_fk" FOREIGN KEY ("media_item_id") REFERENCES "public"."media_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_media" ADD CONSTRAINT "user_media_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_media" ADD CONSTRAINT "user_media_media_item_id_media_items_id_fk" FOREIGN KEY ("media_item_id") REFERENCES "public"."media_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "media_external_ids_provider_ns_ext_uidx" ON "media_external_ids" USING btree ("provider","namespace","external_id");--> statement-breakpoint
CREATE INDEX "media_external_ids_media_item_id_idx" ON "media_external_ids" USING btree ("media_item_id");--> statement-breakpoint
CREATE INDEX "media_items_type_title_idx" ON "media_items" USING btree ("media_type","title");--> statement-breakpoint
CREATE UNIQUE INDEX "user_media_user_media_item_uidx" ON "user_media" USING btree ("user_id","media_item_id");--> statement-breakpoint
CREATE INDEX "user_media_user_status_idx" ON "user_media" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "user_media_user_watchlist_idx" ON "user_media" USING btree ("user_id","in_watchlist");--> statement-breakpoint
CREATE INDEX "oidc_auth_states_expires_at_idx" ON "oidc_auth_states" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "user_sessions_user_id_idx" ON "user_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_sessions_expires_at_idx" ON "user_sessions" USING btree ("expires_at");