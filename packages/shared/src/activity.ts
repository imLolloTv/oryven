import { z } from "zod";
import { paginationMetaSchema } from "./api.ts";
import { mediaTypeSchema } from "./media.ts";

/**
 * Strictly excludes `userId` — ownership is derived exclusively from the authenticated session.
 */
export const logActivitySchema = z
  .object({
    mediaItemId: z.string().uuid(),
    watchedAt: z
      .string()
      .datetime({ offset: true })
      .optional()
      .transform((value) => value ?? new Date().toISOString()),
    isRewatch: z.boolean().optional(),
    notes: z.string().max(10_000).nullable().optional(),
    idempotencyKey: z.string().trim().min(1).max(255).optional(),
    markCompleted: z.boolean().default(true),
  })
  .strict();
export type LogActivityInput = z.infer<typeof logActivitySchema>;

export const updateActivitySchema = z
  .object({
    watchedAt: z.string().datetime({ offset: true }).optional(),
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

export const activityEntrySchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  mediaItemId: z.string().uuid(),
  watchedAt: z.string(),
  isRewatch: z.boolean(),
  notes: z.string().nullable(),
  idempotencyKey: z.string().nullable(),
  mediaItem: activityMediaSummarySchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ActivityEntry = z.infer<typeof activityEntrySchema>;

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
