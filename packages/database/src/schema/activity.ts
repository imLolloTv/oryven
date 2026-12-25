import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { mediaItems, tvEpisodes } from "./catalog.ts";
import { users } from "./users.ts";

/**
 * Append-only personal watch & rewatch history (movies and TV episodes).
 * Protected by server-side ownership checks AND PostgreSQL Row Level Security.
 * Rewatches always insert new rows rather than overwriting prior watches.
 */
export const mediaActivity = pgTable(
  "media_activity",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mediaItemId: uuid("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "restrict" }),
    tvEpisodeId: uuid("tv_episode_id").references(() => tvEpisodes.id, { onDelete: "restrict" }),
    watchedAt: timestamp("watched_at", { withTimezone: true }),
    watchedTimeKnown: boolean("watched_time_known").default(true).notNull(),
    isRewatch: boolean("is_rewatch").default(false).notNull(),
    source: varchar("source", { length: 120 }),
    notes: text("notes"),
    idempotencyKey: varchar("idempotency_key", { length: 255 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("media_activity_user_idempotency_uidx").on(table.userId, table.idempotencyKey),
    index("media_activity_user_watched_at_idx").on(table.userId, table.watchedAt),
    index("media_activity_user_media_watched_idx").on(
      table.userId,
      table.mediaItemId,
      table.watchedAt,
    ),
    index("media_activity_user_episode_watched_idx").on(
      table.userId,
      table.mediaItemId,
      table.tvEpisodeId,
      table.watchedAt,
    ),
  ],
);

/**
 * Per-user exact playback/resume position for movies and individual TV episodes.
 * Protected by server-side ownership checks AND PostgreSQL Row Level Security.
 * Cleared automatically when a full watch is logged for the same movie or episode.
 */
export const userPlaybackProgress = pgTable(
  "user_playback_progress",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mediaItemId: uuid("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "cascade" }),
    tvEpisodeId: uuid("tv_episode_id").references(() => tvEpisodes.id, { onDelete: "cascade" }),
    positionSeconds: integer("position_seconds").default(0).notNull(),
    durationSeconds: integer("duration_seconds"),
    progressPercent: integer("progress_percent").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("user_playback_progress_user_updated_idx").on(table.userId, table.updatedAt),
    index("user_playback_progress_user_media_idx").on(table.userId, table.mediaItemId),
    check("user_playback_progress_position_chk", sql`${table.positionSeconds} >= 0`),
    check(
      "user_playback_progress_percent_chk",
      sql`${table.progressPercent} >= 0 AND ${table.progressPercent} <= 100`,
    ),
  ],
);

/**
 * Per-user ignored TV seasons and episodes.
 * When `tvEpisodeId` is NULL, the entire `seasonNumber` is ignored (including future/unsynced episodes).
 * When `tvEpisodeId` is non-NULL, that specific episode is ignored.
 * Ignored items are excluded from Next Up, unwatched counts, and completion denominators.
 */
export const userTvIgnores = pgTable(
  "user_tv_ignores",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mediaItemId: uuid("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "cascade" }),
    seasonNumber: integer("season_number").notNull(),
    tvEpisodeId: uuid("tv_episode_id").references(() => tvEpisodes.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("user_tv_ignores_user_media_idx").on(table.userId, table.mediaItemId),
    uniqueIndex("user_tv_ignores_season_uidx")
      .on(table.userId, table.mediaItemId, table.seasonNumber)
      .where(sql`${table.tvEpisodeId} IS NULL`),
    uniqueIndex("user_tv_ignores_episode_uidx")
      .on(table.userId, table.tvEpisodeId)
      .where(sql`${table.tvEpisodeId} IS NOT NULL`),
    check("user_tv_ignores_season_number_chk", sql`${table.seasonNumber} >= 0`),
  ],
);

export type MediaActivityRow = typeof mediaActivity.$inferSelect;
export type NewMediaActivityRow = typeof mediaActivity.$inferInsert;
export type UserPlaybackProgressRow = typeof userPlaybackProgress.$inferSelect;
export type NewUserPlaybackProgressRow = typeof userPlaybackProgress.$inferInsert;
export type UserTvIgnoreRow = typeof userTvIgnores.$inferSelect;
export type NewUserTvIgnoreRow = typeof userTvIgnores.$inferInsert;
