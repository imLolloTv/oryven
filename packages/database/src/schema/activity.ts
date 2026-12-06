import {
  boolean,
  index,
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
    watchedAt: timestamp("watched_at", { withTimezone: true }).notNull(),
    isRewatch: boolean("is_rewatch").default(false).notNull(),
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

export type MediaActivityRow = typeof mediaActivity.$inferSelect;
export type NewMediaActivityRow = typeof mediaActivity.$inferInsert;
