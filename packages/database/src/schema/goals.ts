import { index, integer, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { users } from "./users.ts";

/**
 * Personal watching goals (PD-040).
 * Strictly user-owned and protected by PostgreSQL Row Level Security.
 */
export const userGoals = pgTable(
  "user_goals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 128 }).notNull(),
    metric: varchar("metric", { length: 32 }).notNull(), // "movies_watched" | "episodes_watched" | "hours_watched"
    period: varchar("period", { length: 16 }).notNull(), // "monthly" | "yearly"
    targetValue: integer("target_value").notNull(),
    periodYear: integer("period_year").notNull(),
    periodMonth: integer("period_month"), // 1-12 when period = "monthly"
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("user_goals_user_period_idx").on(table.userId, table.periodYear)],
);

export type UserGoalRow = typeof userGoals.$inferSelect;
export type NewUserGoalRow = typeof userGoals.$inferInsert;
