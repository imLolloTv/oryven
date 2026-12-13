import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { mediaItems } from "./catalog.ts";
import { collections } from "./collections.ts";
import { users } from "./users.ts";

/**
 * Per-section privacy & community preferences (PD-026, PD-027, PD-030, PD-036).
 * Defaults: profile = "community", library/activity/reviews/lists = "private", autoPublishActivity = false.
 */
export const userPrivacySettings = pgTable("user_privacy_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  bio: text("bio"),
  profileVisibility: varchar("profile_visibility", { length: 24 }).default("community").notNull(),
  libraryVisibility: varchar("library_visibility", { length: 24 }).default("followers").notNull(),
  activityVisibility: varchar("activity_visibility", { length: 24 }).default("community").notNull(),
  reviewsVisibility: varchar("reviews_visibility", { length: 24 }).default("community").notNull(),
  listsVisibility: varchar("lists_visibility", { length: 24 }).default("friends").notNull(),
  requireFollowApproval: boolean("require_follow_approval").default(false).notNull(),
  autoPublishActivity: boolean("auto_publish_activity").default(false).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Unidirectional follows with optional target approval (PD-018, PD-030).
 */
export const userFollows = pgTable(
  "user_follows",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    followerId: uuid("follower_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    followingId: uuid("following_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 24 }).default("accepted").notNull(), // "accepted" | "pending"
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("user_follows_pair_uidx").on(table.followerId, table.followingId),
    index("user_follows_following_idx").on(table.followingId, table.status),
  ],
);

/**
 * Explicit reciprocal friendships distinct from follows (PD-018).
 */
export const userFriendships = pgTable(
  "user_friendships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requesterId: uuid("requester_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    addresseeId: uuid("addressee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 24 }).default("pending").notNull(), // "pending" | "accepted" | "declined"
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("user_friendships_pair_uidx").on(table.requesterId, table.addresseeId),
    index("user_friendships_addressee_idx").on(table.addresseeId, table.status),
  ],
);

/**
 * Strict reciprocal blocks (PD-031): blocked pairs are invisible to each other everywhere.
 */
export const userBlocks = pgTable(
  "user_blocks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    blockerId: uuid("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: uuid("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("user_blocks_pair_uidx").on(table.blockerId, table.blockedId),
    index("user_blocks_blocked_idx").on(table.blockedId),
  ],
);

/**
 * One-way feed mutes (PD-018).
 */
export const userMutes = pgTable(
  "user_mutes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    muterId: uuid("muter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mutedId: uuid("muted_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("user_mutes_pair_uidx").on(table.muterId, table.mutedId)],
);

/**
 * Published or private media reviews with independent optional rating (PD-033).
 */
export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mediaItemId: uuid("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "restrict" }),
    rating: numeric("rating", { precision: 3, scale: 1 }),
    body: text("body"),
    containsSpoilers: boolean("contains_spoilers").default(false).notNull(),
    visibility: varchar("visibility", { length: 24 }).default("community").notNull(),
    isHidden: boolean("is_hidden").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("reviews_user_media_uidx").on(table.userId, table.mediaItemId),
    index("reviews_media_created_idx").on(table.mediaItemId, table.createdAt),
    check(
      "reviews_rating_range_chk",
      sql`${table.rating} IS NULL OR (${table.rating} >= 0 AND ${table.rating} <= 10)`,
    ),
  ],
);

/**
 * Social comments on reviews, shared collections, and polls (PD-020, PD-039).
 */
export const socialComments = pgTable(
  "social_comments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: varchar("target_type", { length: 24 }).notNull(), // "review" | "collection" | "poll"
    targetId: uuid("target_id").notNull(),
    body: text("body").notNull(),
    isHidden: boolean("is_hidden").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("social_comments_target_idx").on(table.targetType, table.targetId, table.createdAt),
  ],
);

/**
 * Bounded reactions (like + limited set: love, laugh, wow, fire — PD-034).
 */
export const socialReactions = pgTable(
  "social_reactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: varchar("target_type", { length: 24 }).notNull(), // "review" | "comment" | "collection" | "poll"
    targetId: uuid("target_id").notNull(),
    reaction: varchar("reaction", { length: 24 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("social_reactions_unique_uidx").on(
      table.userId,
      table.targetType,
      table.targetId,
      table.reaction,
    ),
    index("social_reactions_target_idx").on(table.targetType, table.targetId),
  ],
);

/**
 * Collaborative collection permissions (PD-035).
 */
export const collectionCollaborators = pgTable(
  "collection_collaborators",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 24 }).default("viewer").notNull(), // "editor" | "viewer"
    status: varchar("status", { length: 24 }).default("accepted").notNull(), // "pending" | "accepted"
    addedByUserId: uuid("added_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("collection_collaborators_pair_uidx").on(table.collectionId, table.userId),
    index("collection_collaborators_user_idx").on(table.userId),
  ],
);

/**
 * Community polls with anonymity, multi-select, vote edits, expiry, and results visibility (PD-037).
 */
export const polls = pgTable(
  "polls",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    creatorId: uuid("creator_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    question: varchar("question", { length: 280 }).notNull(),
    description: text("description"),
    isAnonymous: boolean("is_anonymous").default(false).notNull(),
    allowMultiple: boolean("allow_multiple").default(false).notNull(),
    allowVoteChange: boolean("allow_vote_change").default(true).notNull(),
    resultsVisibility: varchar("results_visibility", { length: 24 }).default("always").notNull(), // "always" | "after_vote" | "after_close"
    closesAt: timestamp("closes_at", { withTimezone: true }),
    isHidden: boolean("is_hidden").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("polls_created_idx").on(table.createdAt)],
);

export const pollOptions = pgTable(
  "poll_options",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    pollId: uuid("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 160 }).notNull(),
    position: integer("position").notNull(),
  },
  (table) => [index("poll_options_poll_pos_idx").on(table.pollId, table.position)],
);

export const pollVotes = pgTable(
  "poll_votes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    pollId: uuid("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "cascade" }),
    optionId: uuid("option_id")
      .notNull()
      .references(() => pollOptions.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("poll_votes_unique_uidx").on(table.pollId, table.optionId, table.userId),
    index("poll_votes_poll_idx").on(table.pollId),
  ],
);

/**
 * Community moderation reports, immutable action audit trail, and user appeals (PD-038).
 */
export const moderationReports = pgTable(
  "moderation_reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: varchar("target_type", { length: 24 }).notNull(), // "user" | "review" | "comment" | "poll" | "collection"
    targetId: uuid("target_id").notNull(),
    category: varchar("category", { length: 32 }).notNull(), // "spam" | "harassment" | "spoilers" | "inappropriate" | "other"
    reason: text("reason").notNull(),
    status: varchar("status", { length: 24 }).default("open").notNull(), // "open" | "resolved" | "dismissed"
    resolvedByUserId: uuid("resolved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    resolutionNote: text("resolution_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("moderation_reports_status_created_idx").on(table.status, table.createdAt)],
);

export const moderationActions = pgTable(
  "moderation_actions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    moderatorId: uuid("moderator_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reportId: uuid("report_id").references(() => moderationReports.id, { onDelete: "set null" }),
    targetType: varchar("target_type", { length: 24 }).notNull(),
    targetId: uuid("target_id").notNull(),
    action: varchar("action", { length: 32 }).notNull(), // "dismiss" | "hide_content" | "restore_content" | "warn_user" | "suspend_user" | "unsuspend_user"
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("moderation_actions_created_idx").on(table.createdAt)],
);

export const moderationAppeals = pgTable(
  "moderation_appeals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actionId: uuid("action_id")
      .notNull()
      .references(() => moderationActions.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    status: varchar("status", { length: 24 }).default("open").notNull(), // "open" | "upheld" | "overturned"
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    decisionNote: text("decision_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("moderation_appeals_status_idx").on(table.status, table.createdAt)],
);

export type UserPrivacySettingsRow = typeof userPrivacySettings.$inferSelect;
export type ReviewRow = typeof reviews.$inferSelect;
export type SocialCommentRow = typeof socialComments.$inferSelect;
export type PollRow = typeof polls.$inferSelect;
export type ModerationReportRow = typeof moderationReports.$inferSelect;
export type ModerationActionRow = typeof moderationActions.$inferSelect;
export type ModerationAppealRow = typeof moderationAppeals.$inferSelect;
