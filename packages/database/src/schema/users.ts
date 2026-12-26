import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { userRoleEnum } from "./enums.ts";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  username: varchar("username", { length: 64 }).notNull().unique(),
  usernameConfirmed: boolean("username_confirmed").default(true).notNull(),
  displayName: varchar("display_name", { length: 128 }),
  email: varchar("email", { length: 320 }),
  passwordHash: text("password_hash"),
  avatarUrl: text("avatar_url"),
  locale: varchar("locale", { length: 16 }).default("en").notNull(),
  seasonalDecorationsEnabled: boolean("seasonal_decorations_enabled").default(true).notNull(),
  role: userRoleEnum("role").default("USER").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  approvalStatus: varchar("approval_status", { length: 32 }).default("approved").notNull(),
  termsAcceptedVersion: varchar("terms_accepted_version", { length: 32 }),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const userTermsAcceptances = pgTable(
  "user_terms_acceptances",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    termsVersion: varchar("terms_version", { length: 32 }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("user_terms_acceptances_user_version_uidx").on(table.userId, table.termsVersion),
    index("user_terms_acceptances_user_id_idx").on(table.userId),
  ],
);

/**
 * OIDC external identity mapping.
 * Authentication never relies on email alone; (issuer, subject) uniquely identifies a principal.
 */
export const userIdentities = pgTable(
  "user_identities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    issuer: text("issuer").notNull(),
    subject: text("subject").notNull(),
    email: varchar("email", { length: 320 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("user_identities_issuer_subject_uidx").on(table.issuer, table.subject),
    index("user_identities_user_id_idx").on(table.userId),
  ],
);

/**
 * Personal user-scoped API keys (SHA-256 hashed, revocable, RLS-protected) for plugins, scripts, webhooks & MCP (#14).
 */
export const userApiKeys = pgTable(
  "user_api_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 128 }).notNull(),
    keyPrefix: varchar("key_prefix", { length: 24 }).notNull(),
    keyHash: varchar("key_hash", { length: 64 }).notNull().unique(),
    scopes: jsonb("scopes").$type<string[]>().default([]).notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("user_api_keys_user_id_idx").on(table.userId)],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type UserTermsAcceptanceRow = typeof userTermsAcceptances.$inferSelect;
export type UserIdentityRow = typeof userIdentities.$inferSelect;
export type NewUserIdentityRow = typeof userIdentities.$inferInsert;
export type UserApiKeyRow = typeof userApiKeys.$inferSelect;
export type NewUserApiKeyRow = typeof userApiKeys.$inferInsert;
