import { pgEnum } from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", ["OWNER", "ADMIN", "USER"]);

export const mediaTypeEnum = pgEnum("media_type", [
  "movie",
  "tv_show",
  "anime",
  "manga",
  "book",
  "audiobook",
  "game",
  "music",
  "podcast",
]);

export const libraryStatusEnum = pgEnum("library_status", [
  "planned",
  "in_progress",
  "completed",
  "paused",
  "dropped",
]);

export const jobStatusEnum = pgEnum("job_status", [
  "pending",
  "running",
  "completed",
  "failed",
  "cancelled",
]);

export const installationStatusEnum = pgEnum("installation_status", [
  "UNINITIALIZED",
  "INITIALIZED",
]);
