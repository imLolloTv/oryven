import { z } from "zod";
import { paginationMetaSchema } from "./api.ts";
import { mediaTypeSchema } from "./media.ts";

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
      .transform((value) => (value === undefined ? new Date().toISOString() : value)),
    dateUnknown: z.boolean().optional(),
    isRewatch: z.boolean().optional(),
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
    watchedAt: z.string().datetime({ offset: true }).nullable().optional(),
    isRewatch: z.boolean().optional(),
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
  isRewatch: z.boolean(),
  notes: z.string().nullable(),
  idempotencyKey: z.string().nullable(),
  mediaItem: activityMediaSummarySchema.optional(),
  episode: activityEpisodeSummarySchema.nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ActivityEntry = z.infer<typeof activityEntrySchema>;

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
  }),
});
export type NextUpItem = z.infer<typeof nextUpItemSchema>;

export const nextUpResponseSchema = z.object({
  items: z.array(nextUpItemSchema),
  upcoming: z.array(nextUpItemSchema).default([]),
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
