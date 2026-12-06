import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { mediaTypeEnum } from "./enums.ts";

/**
 * Global deduplicated media catalog. Shared across all users; personal data is never stored here.
 */
export const mediaItems = pgTable(
  "media_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mediaType: mediaTypeEnum("media_type").notNull(),
    title: varchar("title", { length: 512 }).notNull(),
    originalTitle: varchar("original_title", { length: 512 }),
    overview: text("overview"),
    releaseDate: varchar("release_date", { length: 32 }),
    posterUrl: text("poster_url"),
    backdropUrl: text("backdrop_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("media_items_type_title_idx").on(table.mediaType, table.title)],
);

/**
 * Provider-namespaced external identifiers (e.g. tmdb/movie/550, imdb/title/tt0137523).
 */
export const mediaExternalIds = pgTable(
  "media_external_ids",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mediaItemId: uuid("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 64 }).notNull(),
    namespace: varchar("namespace", { length: 64 }).default("default").notNull(),
    externalId: varchar("external_id", { length: 255 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("media_external_ids_provider_ns_ext_uidx").on(
      table.provider,
      table.namespace,
      table.externalId,
    ),
    index("media_external_ids_media_item_id_idx").on(table.mediaItemId),
  ],
);

/**
 * Movie-specific catalog metadata extending `media_items`.
 */
export const movieDetails = pgTable("movie_details", {
  mediaItemId: uuid("media_item_id")
    .primaryKey()
    .references(() => mediaItems.id, { onDelete: "cascade" }),
  runtimeMinutes: integer("runtime_minutes"),
  tagline: varchar("tagline", { length: 512 }),
  status: varchar("status", { length: 64 }),
  imdbId: varchar("imdb_id", { length: 32 }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type MediaItemRow = typeof mediaItems.$inferSelect;
export type NewMediaItemRow = typeof mediaItems.$inferInsert;
export type MediaExternalIdRow = typeof mediaExternalIds.$inferSelect;
export type NewMediaExternalIdRow = typeof mediaExternalIds.$inferInsert;
export type MovieDetailsRow = typeof movieDetails.$inferSelect;
export type NewMovieDetailsRow = typeof movieDetails.$inferInsert;
