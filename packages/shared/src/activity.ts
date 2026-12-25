import { z } from "zod";
import { paginationMetaSchema } from "./api.ts";
import { mediaTypeSchema } from "./media.ts";

const MAX_FUTURE_WATCHED_AT_SKEW_MS = 5 * 60 * 1000;

function isNotFutureWatchedAt(value: string | null | undefined): boolean {
  if (!value) return true;
  return new Date(value).getTime() <= Date.now() + MAX_FUTURE_WATCHED_AT_SKEW_MS;
}

/**
 * Strictly excludes `userId` — ownership is derived exclusively from the authenticated session.
 */
export const logActivitySchema = z
  .object({
    mediaItemId: z.string().uuid(),
    tvEpisodeId: z.string().uuid().nullable().optional(),
    watchedAt: z
      .string()
      .datetime({ offset: true })
      .nullable()
      .optional()
      .refine(isNotFutureWatchedAt, { message: "watchedAt cannot be in the future" })
      .transform((value) => (value === undefined ? new Date().toISOString() : value)),
    dateUnknown: z.boolean().optional(),
    watchedTimeKnown: z.boolean().optional(),
    isRewatch: z.boolean().optional(),
    source: z.string().trim().min(1).max(120).nullable().optional(),
    notes: z.string().max(10_000).nullable().optional(),
    idempotencyKey: z.string().trim().min(1).max(255).optional(),
    markCompleted: z.boolean().default(true),
  })
  .strict();
export type LogActivityInput = z.input<typeof logActivitySchema>;

export const batchLogActivitySchema = z
  .object({
    items: z.array(logActivitySchema).min(1).max(200),
  })
  .strict();
export type BatchLogActivityInput = z.input<typeof batchLogActivitySchema>;

export const updateActivitySchema = z
  .object({
    watchedAt: z
      .string()
      .datetime({ offset: true })
      .nullable()
      .optional()
      .refine(isNotFutureWatchedAt, { message: "watchedAt cannot be in the future" }),
    watchedTimeKnown: z.boolean().optional(),
    isRewatch: z.boolean().optional(),
    source: z.string().trim().min(1).max(120).nullable().optional(),
    notes: z.string().max(10_000).nullable().optional(),
  })
  .strict();
export type UpdateActivityInput = z.infer<typeof updateActivitySchema>;

export const activityMediaSummarySchema = z.object({
  id: z.string().uuid(),
  mediaType: mediaTypeSchema,
  title: z.string(),
  releaseDate: z.string().nullable(),
  posterUrl: z.string().nullable(),
});

export const activityEpisodeSummarySchema = z.object({
  id: z.string().uuid(),
  seasonNumber: z.number().int().nonnegative(),
  episodeNumber: z.number().int().positive(),
  name: z.string(),
});

export const activityEntrySchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  mediaItemId: z.string().uuid(),
  tvEpisodeId: z.string().uuid().nullable().default(null),
  watchedAt: z.string().nullable(),
  watchedTimeKnown: z.boolean().default(true),
  isRewatch: z.boolean(),
  source: z.string().nullable().default(null),
  notes: z.string().nullable(),
  idempotencyKey: z.string().nullable(),
  mediaItem: activityMediaSummarySchema.optional(),
  episode: activityEpisodeSummarySchema.nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ActivityEntry = z.infer<typeof activityEntrySchema>;

export const playbackProgressSummarySchema = z.object({
  positionSeconds: z.number().int().nonnegative(),
  durationSeconds: z.number().int().positive().nullable(),
  progressPercent: z.number().int().min(0).max(100),
  updatedAt: z.string(),
});
export type PlaybackProgressSummary = z.infer<typeof playbackProgressSummarySchema>;

export const playbackProgressEntrySchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  mediaItemId: z.string().uuid(),
  tvEpisodeId: z.string().uuid().nullable(),
  positionSeconds: z.number().int().nonnegative(),
  durationSeconds: z.number().int().positive().nullable(),
  progressPercent: z.number().int().min(0).max(100),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type PlaybackProgressEntry = z.infer<typeof playbackProgressEntrySchema>;

export const upsertPlaybackProgressSchema = z
  .object({
    mediaItemId: z.string().uuid(),
    tvEpisodeId: z.string().uuid().nullable().optional(),
    positionSeconds: z
      .number()
      .int()
      .min(0)
      .max(86_400 * 7),
    durationSeconds: z
      .number()
      .int()
      .min(1)
      .max(86_400 * 7)
      .nullable()
      .optional(),
    progressPercent: z.number().int().min(0).max(100).optional(),
  })
  .strict();
export type UpsertPlaybackProgressInput = z.infer<typeof upsertPlaybackProgressSchema>;

export const playbackProgressQuerySchema = z.object({
  mediaItemId: z.string().uuid().optional(),
  tvEpisodeId: z.string().uuid().optional(),
});
export type PlaybackProgressQuery = z.infer<typeof playbackProgressQuerySchema>;

export const playbackProgressListResponseSchema = z.object({
  items: z.array(playbackProgressEntrySchema),
});
export type PlaybackProgressListResponse = z.infer<typeof playbackProgressListResponseSchema>;

export const nextUpItemSchema = z.object({
  mediaItemId: z.string().uuid(),
  title: z.string(),
  posterUrl: z.string().nullable(),
  backdropUrl: z.string().nullable(),
  watchedRegularEpisodes: z.number().int().nonnegative(),
  totalRegularEpisodes: z.number().int().nonnegative(),
  completionPercentage: z.number().int().min(0).max(100),
  nextEpisode: z.object({
    id: z.string().uuid(),
    seasonNumber: z.number().int().positive(),
    episodeNumber: z.number().int().positive(),
    name: z.string(),
    airDate: z.string().nullable(),
    stillUrl: z.string().nullable(),
    playbackProgress: playbackProgressSummarySchema.nullable().optional(),
  }),
});
export type NextUpItem = z.infer<typeof nextUpItemSchema>;

export const nextUpResponseSchema = z.object({
  items: z.array(nextUpItemSchema),
  upcoming: z.array(nextUpItemSchema).default([]),
  hasMore: z.boolean().optional(),
});
export type NextUpResponse = z.infer<typeof nextUpResponseSchema>;

export const activityListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  mediaItemId: z.string().uuid().optional(),
});
export type ActivityListQuery = z.infer<typeof activityListQuerySchema>;

export const paginatedActivityResponseSchema = z.object({
  items: z.array(activityEntrySchema),
  pagination: paginationMetaSchema,
});
export type PaginatedActivityResponse = z.infer<typeof paginatedActivityResponseSchema>;
