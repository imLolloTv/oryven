import {
  index,
  integer,
  pgTable,
  primaryKey,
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

/**
 * Normalized genres shared across catalog items.
 */
export const mediaGenres = pgTable("media_genres", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: varchar("slug", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 128 }).notNull(),
});

export const mediaItemGenres = pgTable(
  "media_item_genres",
  {
    mediaItemId: uuid("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "cascade" }),
    genreId: uuid("genre_id")
      .notNull()
      .references(() => mediaGenres.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.mediaItemId, table.genreId] })],
);

/**
 * People (cast & crew) deduplicated by provider external identity.
 */
export const mediaPeople = pgTable(
  "media_people",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 256 }).notNull(),
    externalProvider: varchar("external_provider", { length: 64 }),
    externalId: varchar("external_id", { length: 128 }),
    profileUrl: text("profile_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("media_people_provider_ext_uidx").on(table.externalProvider, table.externalId),
  ],
);

export const mediaCredits = pgTable(
  "media_credits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mediaItemId: uuid("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => mediaPeople.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 32 }).notNull(), // "cast" | "director"
    characterName: varchar("character_name", { length: 256 }),
    orderIndex: integer("order_index").default(0).notNull(),
  },
  (table) => [
    index("media_credits_item_role_order_idx").on(table.mediaItemId, table.role, table.orderIndex),
  ],
);

export type MediaItemRow = typeof mediaItems.$inferSelect;
export type NewMediaItemRow = typeof mediaItems.$inferInsert;
export type MediaExternalIdRow = typeof mediaExternalIds.$inferSelect;
export type NewMediaExternalIdRow = typeof mediaExternalIds.$inferInsert;
export type MovieDetailsRow = typeof movieDetails.$inferSelect;
export type NewMovieDetailsRow = typeof movieDetails.$inferInsert;
export type MediaGenreRow = typeof mediaGenres.$inferSelect;
export type MediaPersonRow = typeof mediaPeople.$inferSelect;
export type MediaCreditRow = typeof mediaCredits.$inferSelect;
