CREATE TABLE "media_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"media_item_id" uuid NOT NULL,
	"watched_at" timestamp with time zone NOT NULL,
	"is_rewatch" boolean DEFAULT false NOT NULL,
	"notes" text,
	"idempotency_key" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_credits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"media_item_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"role" varchar(32) NOT NULL,
	"character_name" varchar(256),
	"order_index" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_genres" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(64) NOT NULL,
	"name" varchar(128) NOT NULL,
	CONSTRAINT "media_genres_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "media_item_genres" (
	"media_item_id" uuid NOT NULL,
	"genre_id" uuid NOT NULL,
	CONSTRAINT "media_item_genres_media_item_id_genre_id_pk" PRIMARY KEY("media_item_id","genre_id")
);
--> statement-breakpoint
CREATE TABLE "media_people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(256) NOT NULL,
	"external_provider" varchar(64),
	"external_id" varchar(128),
	"profile_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "media_activity" ADD CONSTRAINT "media_activity_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_activity" ADD CONSTRAINT "media_activity_media_item_id_media_items_id_fk" FOREIGN KEY ("media_item_id") REFERENCES "public"."media_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_credits" ADD CONSTRAINT "media_credits_media_item_id_media_items_id_fk" FOREIGN KEY ("media_item_id") REFERENCES "public"."media_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_credits" ADD CONSTRAINT "media_credits_person_id_media_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."media_people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_item_genres" ADD CONSTRAINT "media_item_genres_media_item_id_media_items_id_fk" FOREIGN KEY ("media_item_id") REFERENCES "public"."media_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_item_genres" ADD CONSTRAINT "media_item_genres_genre_id_media_genres_id_fk" FOREIGN KEY ("genre_id") REFERENCES "public"."media_genres"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "media_activity_user_idempotency_uidx" ON "media_activity" USING btree ("user_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "media_activity_user_watched_at_idx" ON "media_activity" USING btree ("user_id","watched_at");--> statement-breakpoint
CREATE INDEX "media_activity_user_media_watched_idx" ON "media_activity" USING btree ("user_id","media_item_id","watched_at");--> statement-breakpoint
CREATE INDEX "media_credits_item_role_order_idx" ON "media_credits" USING btree ("media_item_id","role","order_index");--> statement-breakpoint
CREATE UNIQUE INDEX "media_people_provider_ext_uidx" ON "media_people" USING btree ("external_provider","external_id");