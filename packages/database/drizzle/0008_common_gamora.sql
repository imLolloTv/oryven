CREATE TABLE "tv_episodes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"media_item_id" uuid NOT NULL,
	"tmdb_episode_id" varchar(64),
	"season_number" integer NOT NULL,
	"episode_number" integer NOT NULL,
	"name" varchar(512) NOT NULL,
	"overview" text,
	"air_date" varchar(32),
	"runtime_minutes" integer,
	"still_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tv_seasons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"media_item_id" uuid NOT NULL,
	"tmdb_season_id" varchar(64),
	"season_number" integer NOT NULL,
	"name" varchar(512) NOT NULL,
	"overview" text,
	"air_date" varchar(32),
	"poster_url" text,
	"episode_count" integer DEFAULT 0 NOT NULL,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tv_show_details" (
	"media_item_id" uuid PRIMARY KEY NOT NULL,
	"first_air_date" varchar(32),
	"last_air_date" varchar(32),
	"number_of_seasons" integer,
	"number_of_episodes" integer,
	"episode_run_time_minutes" integer,
	"status" varchar(64),
	"tagline" varchar(512),
	"in_production" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "collection_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"collection_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"media_item_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"notes" text,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "collections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" varchar(128) NOT NULL,
	"description" text,
	"visibility" varchar(32) DEFAULT 'private' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "media_activity" ADD COLUMN "tv_episode_id" uuid;--> statement-breakpoint
ALTER TABLE "tv_episodes" ADD CONSTRAINT "tv_episodes_season_id_tv_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."tv_seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tv_episodes" ADD CONSTRAINT "tv_episodes_media_item_id_media_items_id_fk" FOREIGN KEY ("media_item_id") REFERENCES "public"."media_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tv_seasons" ADD CONSTRAINT "tv_seasons_media_item_id_media_items_id_fk" FOREIGN KEY ("media_item_id") REFERENCES "public"."media_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tv_show_details" ADD CONSTRAINT "tv_show_details_media_item_id_media_items_id_fk" FOREIGN KEY ("media_item_id") REFERENCES "public"."media_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_media_item_id_media_items_id_fk" FOREIGN KEY ("media_item_id") REFERENCES "public"."media_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collections" ADD CONSTRAINT "collections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tv_episodes_media_season_ep_uidx" ON "tv_episodes" USING btree ("media_item_id","season_number","episode_number");--> statement-breakpoint
CREATE INDEX "tv_episodes_season_idx" ON "tv_episodes" USING btree ("season_id","episode_number");--> statement-breakpoint
CREATE UNIQUE INDEX "tv_seasons_media_season_uidx" ON "tv_seasons" USING btree ("media_item_id","season_number");--> statement-breakpoint
CREATE INDEX "tv_seasons_media_item_idx" ON "tv_seasons" USING btree ("media_item_id","season_number");--> statement-breakpoint
CREATE UNIQUE INDEX "collection_items_collection_media_uidx" ON "collection_items" USING btree ("collection_id","media_item_id");--> statement-breakpoint
CREATE INDEX "collection_items_collection_position_idx" ON "collection_items" USING btree ("collection_id","position");--> statement-breakpoint
CREATE INDEX "collection_items_user_idx" ON "collection_items" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "collections_user_updated_idx" ON "collections" USING btree ("user_id","updated_at");--> statement-breakpoint
ALTER TABLE "media_activity" ADD CONSTRAINT "media_activity_tv_episode_id_tv_episodes_id_fk" FOREIGN KEY ("tv_episode_id") REFERENCES "public"."tv_episodes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_activity_user_episode_watched_idx" ON "media_activity" USING btree ("user_id","media_item_id","tv_episode_id","watched_at");