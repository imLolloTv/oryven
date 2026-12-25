import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { installationStatusEnum } from "./enums.ts";
import { users } from "./users.ts";

/**
 * Singleton installation state (always id = 1).
 * Tracks UNINITIALIZED -> INITIALIZED transition, stores ONLY the SHA-256 hash
 * of the one-time setup token while UNINITIALIZED, and persists admin registration mode (PD-029).
 */
export const instanceState = pgTable(
  "instance_state",
  {
    id: integer("id").default(1).primaryKey(),
    status: installationStatusEnum("status").default("UNINITIALIZED").notNull(),
    setupTokenHash: varchar("setup_token_hash", { length: 64 }),
    registrationMode: varchar("registration_mode", { length: 32 }),
    defaultLocale: varchar("default_locale", { length: 16 }).default("en").notNull(),
    seasonalDecorationsEnabled: boolean("seasonal_decorations_enabled").default(true).notNull(),
    initializedAt: timestamp("initialized_at", { withTimezone: true }),
    initializedByUserId: uuid("initialized_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [check("instance_state_singleton_chk", sql`${table.id} = 1`)],
);

/**
 * Admin-issued registration invite tokens (PD-029).
 * Only SHA-256 hex digests of invite tokens are stored server-side.
 */
export const registrationInvites = pgTable(
  "registration_invites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    label: varchar("label", { length: 128 }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    maxUses: integer("max_uses").default(1).notNull(),
    useCount: integer("use_count").default(0).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("registration_invites_created_idx").on(table.createdAt)],
);

/**
 * Singleton instance-level email provider configuration (id = 1).
 * Configured exclusively by instance administrators (#78).
 */
export const instanceEmailSettings = pgTable(
  "instance_email_settings",
  {
    id: integer("id").default(1).primaryKey(),
    enabled: boolean("enabled").default(false).notNull(),
    provider: varchar("provider", { length: 32 }).default("disabled").notNull(),
    fromAddress: varchar("from_address", { length: 320 }),
    fromName: varchar("from_name", { length: 128 }).default("Oryven").notNull(),
    smtpHost: varchar("smtp_host", { length: 255 }),
    smtpPort: integer("smtp_port").default(587).notNull(),
    smtpSecure: boolean("smtp_secure").default(false).notNull(),
    smtpUser: varchar("smtp_user", { length: 320 }),
    smtpPassword: varchar("smtp_password", { length: 1024 }),
    relayUrl: varchar("relay_url", { length: 2048 }),
    relayApiKey: varchar("relay_api_key", { length: 1024 }),
    lastTestStatus: varchar("last_test_status", { length: 64 }),
    lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [check("instance_email_settings_singleton_chk", sql`${table.id} = 1`)],
);

/**
 * Singleton instance-level GitHub integration for installing and updating
 * public and private plugin repositories via OAuth or Personal Access Token.
 */
export const instanceGithubSettings = pgTable(
  "instance_github_settings",
  {
    id: integer("id").default(1).primaryKey(),
    oauthClientId: varchar("oauth_client_id", { length: 256 }),
    oauthClientSecret: varchar("oauth_client_secret", { length: 1024 }),
    authType: varchar("auth_type", { length: 16 }).default("none").notNull(), // "none" | "oauth" | "pat"
    accessToken: varchar("access_token", { length: 1024 }),
    refreshToken: varchar("refresh_token", { length: 1024 }),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    tokenStatus: varchar("token_status", { length: 24 }).default("valid").notNull(), // "valid" | "expired" | "refresh_failed"
    tokenError: text("token_error"),
    accountLogin: varchar("account_login", { length: 128 }),
    accountAvatarUrl: varchar("account_avatar_url", { length: 512 }),
    connectedAt: timestamp("connected_at", { withTimezone: true }),
    updateCheckIntervalHours: integer("update_check_interval_hours").default(6).notNull(),
    lastUpdateCheckAt: timestamp("last_update_check_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [check("instance_github_settings_singleton_chk", sql`${table.id} = 1`)],
);

/**
 * Single-use, time-limited, SHA-256 hashed tokens for password reset & email verification (#78).
 */
export const authActionTokens = pgTable(
  "auth_action_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: varchar("purpose", { length: 32 }).notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("auth_action_tokens_user_purpose_idx").on(table.userId, table.purpose),
    index("auth_action_tokens_expires_idx").on(table.expiresAt),
  ],
);

export type InstanceEmailSettingsRow = typeof instanceEmailSettings.$inferSelect;
export type InstanceGithubSettingsRow = typeof instanceGithubSettings.$inferSelect;
export type AuthActionTokenRow = typeof authActionTokens.$inferSelect;

/**
 * Singleton instance-level Oryven core update settings & cached release metadata (#140).
 * Auto-update is strictly opt-in (disabled by default) and limited to non-breaking releases.
 */
export const instanceUpdateSettings = pgTable(
  "instance_update_settings",
  {
    id: integer("id").default(1).primaryKey(),
    channel: varchar("channel", { length: 16 }).default("stable").notNull(), // "stable" | "beta"
    autoUpdateEnabled: boolean("auto_update_enabled").default(false).notNull(),
    autoUpdateWindowStart: integer("auto_update_window_start").default(3).notNull(), // 0..23 UTC
    autoUpdateWindowEnd: integer("auto_update_window_end").default(5).notNull(), // 0..23 UTC
    checkIntervalHours: integer("check_interval_hours").default(24).notNull(),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    latestVersion: varchar("latest_version", { length: 64 }),
    latestReleaseUrl: varchar("latest_release_url", { length: 512 }),
    latestReleaseNotes: text("latest_release_notes"),
    latestPublishedAt: timestamp("latest_published_at", { withTimezone: true }),
    latestIsBreaking: boolean("latest_is_breaking").default(false).notNull(),
    cachedReleasesJson: jsonb("cached_releases_json")
      .$type<
        Array<{
          version: string;
          tagName: string;
          name: string;
          body: string;
          url: string;
          prerelease: boolean;
          publishedAt: string;
          isBreaking: boolean;
        }>
      >()
      .default([])
      .notNull(),
    lastAutoUpdateAt: timestamp("last_auto_update_at", { withTimezone: true }),
    lastAutoUpdateStatus: varchar("last_auto_update_status", { length: 32 }),
    lastAutoUpdateMessage: text("last_auto_update_message"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [check("instance_update_settings_singleton_chk", sql`${table.id} = 1`)],
);

export type InstanceUpdateSettingsRow = typeof instanceUpdateSettings.$inferSelect;

export type InstanceStateRow = typeof instanceState.$inferSelect;
export type NewInstanceStateRow = typeof instanceState.$inferInsert;
export type RegistrationInviteRow = typeof registrationInvites.$inferSelect;
export type NewRegistrationInviteRow = typeof registrationInvites.$inferInsert;
