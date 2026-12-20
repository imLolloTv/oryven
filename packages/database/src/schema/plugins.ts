import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./users.ts";

/**
 * Installed out-of-process plugins validated against `@oryven/plugin-sdk`.
 * Plugins never receive direct database credentials; active plugins receive a revocable
 * scoped API token whose SHA-256 digest is stored in `token_hash`.
 */
export const installedPlugins = pgTable("installed_plugins", {
  id: varchar("id", { length: 64 }).primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  version: varchar("version", { length: 32 }).notNull(),
  description: text("description").notNull(),
  author: varchar("author", { length: 128 }).notNull(),
  status: varchar("status", { length: 24 }).default("installed").notNull(), // "installed" | "active" | "disabled" | "error"
  manifestJson: jsonb("manifest_json").notNull(),
  approvedPermissions: jsonb("approved_permissions").$type<string[]>().default([]).notNull(),
  configJson: jsonb("config_json").$type<Record<string, unknown>>().default({}).notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).unique(),
  installedByUserId: uuid("installed_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Immutable audit trail of plugin lifecycle and permission approval actions.
 */
export const pluginAuditLogs = pgTable(
  "plugin_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    pluginId: varchar("plugin_id", { length: 64 }).notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: varchar("action", { length: 48 }).notNull(),
    details: jsonb("details").$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("plugin_audit_logs_plugin_created_idx").on(table.pluginId, table.createdAt)],
);

/**
 * User-owned resumable/idempotent import jobs (protected by PostgreSQL RLS).
 */
export const importJobs = pgTable(
  "import_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: varchar("source", { length: 64 }).notNull(),
    pluginId: varchar("plugin_id", { length: 64 }),
    status: varchar("status", { length: 24 }).default("running").notNull(), // "pending" | "running" | "completed" | "failed"
    dryRun: boolean("dry_run").default(false).notNull(),
    totalItems: integer("total_items").default(0).notNull(),
    processedItems: integer("processed_items").default(0).notNull(),
    importedItems: integer("imported_items").default(0).notNull(),
    skippedItems: integer("skipped_items").default(0).notNull(),
    failedItems: integer("failed_items").default(0).notNull(),
    summaryJson: jsonb("summary_json").$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [index("import_jobs_user_created_idx").on(table.userId, table.createdAt)],
);

/**
 * Per-item import errors linked to an import job (protected by PostgreSQL RLS).
 */
export const importErrors = pgTable(
  "import_errors",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => importJobs.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemIndex: integer("item_index").notNull(),
    itemTitle: varchar("item_title", { length: 256 }),
    errorMessage: text("error_message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("import_errors_job_idx").on(table.jobId)],
);

export type InstalledPluginRow = typeof installedPlugins.$inferSelect;
export type ImportJobRow = typeof importJobs.$inferSelect;
export type ImportErrorRow = typeof importErrors.$inferSelect;

/**
 * Isolated key-value storage per plugin (#137).
 * Each plugin can only read/write rows under its own `plugin_id` namespace,
 * optionally scoped to a specific user (`scope_key = 'user:<uuid>'` or `'global'`).
 */
export const pluginKvStorage = pgTable(
  "plugin_kv_storage",
  {
    pluginId: varchar("plugin_id", { length: 64 })
      .notNull()
      .references(() => installedPlugins.id, { onDelete: "cascade" }),
    scopeKey: varchar("scope_key", { length: 128 }).default("global").notNull(),
    key: varchar("key", { length: 128 }).notNull(),
    valueJson: jsonb("value_json").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.pluginId, table.scopeKey, table.key] }),
    index("plugin_kv_storage_plugin_scope_idx").on(table.pluginId, table.scopeKey),
  ],
);

export type PluginKvStorageRow = typeof pluginKvStorage.$inferSelect;
