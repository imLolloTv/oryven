import {
  boolean,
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
 * Per-locale localized metadata cache for global catalog items.
 * Keeps `media_items` canonical while allowing users with different language
 * preferences to view localized titles, overviews, taglines, and artwork.
 */
export const mediaItemLocalizations = pgTable(
  "media_item_localizations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mediaItemId: uuid("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "cascade" }),
    locale: varchar("locale", { length: 16 }).notNull(),
    title: varchar("title", { length: 512 }).notNull(),
    overview: text("overview"),
    tagline: varchar("tagline", { length: 512 }),
    posterUrl: text("poster_url"),
    backdropUrl: text("backdrop_url"),
    syncedAt: timestamp("synced_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("media_item_localizations_item_locale_uidx").on(table.mediaItemId, table.locale),
    index("media_item_localizations_locale_idx").on(table.locale),
  ],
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

/**
 * TV show catalog metadata extending `media_items` (shared globally).
 */
export const tvShowDetails = pgTable("tv_show_details", {
  mediaItemId: uuid("media_item_id")
    .primaryKey()
    .references(() => mediaItems.id, { onDelete: "cascade" }),
  firstAirDate: varchar("first_air_date", { length: 32 }),
  lastAirDate: varchar("last_air_date", { length: 32 }),
  numberOfSeasons: integer("number_of_seasons"),
  numberOfEpisodes: integer("number_of_episodes"),
  episodeRunTimeMinutes: integer("episode_run_time_minutes"),
  status: varchar("status", { length: 64 }),
  tagline: varchar("tagline", { length: 512 }),
  inProduction: boolean("in_production").default(false).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Canonical seasons belonging to a TV show catalog record.
 */
export const tvSeasons = pgTable(
  "tv_seasons",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mediaItemId: uuid("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "cascade" }),
    tmdbSeasonId: varchar("tmdb_season_id", { length: 64 }),
    seasonNumber: integer("season_number").notNull(),
    name: varchar("name", { length: 512 }).notNull(),
    overview: text("overview"),
    airDate: varchar("air_date", { length: 32 }),
    posterUrl: text("poster_url"),
    episodeCount: integer("episode_count").default(0).notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("tv_seasons_media_season_uidx").on(table.mediaItemId, table.seasonNumber),
    index("tv_seasons_media_item_idx").on(table.mediaItemId, table.seasonNumber),
  ],
);

/**
 * Canonical episodes belonging to a TV season catalog record.
 */
export const tvEpisodes = pgTable(
  "tv_episodes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => tvSeasons.id, { onDelete: "cascade" }),
    mediaItemId: uuid("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "cascade" }),
    tmdbEpisodeId: varchar("tmdb_episode_id", { length: 64 }),
    seasonNumber: integer("season_number").notNull(),
    episodeNumber: integer("episode_number").notNull(),
    name: varchar("name", { length: 512 }).notNull(),
    overview: text("overview"),
    airDate: varchar("air_date", { length: 32 }),
    runtimeMinutes: integer("runtime_minutes"),
    stillUrl: text("still_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("tv_episodes_media_season_ep_uidx").on(
      table.mediaItemId,
      table.seasonNumber,
      table.episodeNumber,
    ),
    index("tv_episodes_season_idx").on(table.seasonId, table.episodeNumber),
  ],
);

/**
 * Localized episode names and overviews cached per locale (e.g. "it", "es", "fr")
 * while keeping `tv_episodes` in canonical English.
 */
export const tvEpisodeLocalizations = pgTable(
  "tv_episode_localizations",
  {
    tvEpisodeId: uuid("tv_episode_id")
      .notNull()
      .references(() => tvEpisodes.id, { onDelete: "cascade" }),
    locale: varchar("locale", { length: 16 }).notNull(),
    name: varchar("name", { length: 512 }).notNull(),
    overview: text("overview"),
    syncedAt: timestamp("synced_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.tvEpisodeId, table.locale] }),
    index("tv_episode_localizations_locale_idx").on(table.locale),
  ],
);

export type TvShowDetailsRow = typeof tvShowDetails.$inferSelect;
export type TvSeasonRow = typeof tvSeasons.$inferSelect;
export type TvEpisodeRow = typeof tvEpisodes.$inferSelect;
export type TvEpisodeLocalizationRow = typeof tvEpisodeLocalizations.$inferSelect;
