import { z } from "zod";
import { paginationMetaSchema } from "./api.ts";
import { libraryStatusSchema, mediaTypeSchema } from "./media.ts";

const ratingSchema = z
  .number()
  .min(0)
  .max(10)
  .refine((value) => Math.round(value * 10) === value * 10, {
    message: "Rating supports at most one decimal place (0.0 to 10.0)",
  });

/**
 * Strictly excludes `userId` — the server always derives ownership from the authenticated session.
 */
export const addLibraryEntrySchema = z
  .object({
    mediaItemId: z.string().uuid(),
    status: libraryStatusSchema.default("planned"),
    inWatchlist: z.boolean().default(false),
    rating: ratingSchema.nullable().optional(),
    notes: z.string().max(10_000).nullable().optional(),
  })
  .strict();
export type AddLibraryEntryInput = z.infer<typeof addLibraryEntrySchema>;

export const updateLibraryEntrySchema = z
  .object({
    status: libraryStatusSchema.optional(),
    inWatchlist: z.boolean().optional(),
    rating: ratingSchema.nullable().optional(),
    notes: z.string().max(10_000).nullable().optional(),
  })
  .strict();
export type UpdateLibraryEntryInput = z.infer<typeof updateLibraryEntrySchema>;

export const libraryMediaSummarySchema = z.object({
  id: z.string().uuid(),
  mediaType: mediaTypeSchema,
  title: z.string(),
  originalTitle: z.string().nullable(),
  overview: z.string().nullable(),
  releaseDate: z.string().nullable(),
  posterUrl: z.string().nullable(),
  backdropUrl: z.string().nullable(),
  runtimeMinutes: z.number().int().nullable(),
});
export type LibraryMediaSummary = z.infer<typeof libraryMediaSummarySchema>;

export const libraryProgressSummarySchema = z.object({
  watchedEpisodes: z.number().int().nonnegative(),
  totalEpisodes: z.number().int().nonnegative(),
  completionPercentage: z.number().int().min(0).max(100),
});

export const libraryEntrySchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  mediaItemId: z.string().uuid(),
  status: libraryStatusSchema,
  inWatchlist: z.boolean(),
  rating: z.number().nullable(),
  notes: z.string().nullable(),
  mediaItem: libraryMediaSummarySchema.optional(),
  progress: libraryProgressSummarySchema.nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type LibraryEntry = z.infer<typeof libraryEntrySchema>;

export const librarySortSchema = z.enum([
  "updated_desc",
  "created_desc",
  "rating_desc",
  "title_asc",
]);
export type LibrarySort = z.infer<typeof librarySortSchema>;

export const libraryListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  mediaType: mediaTypeSchema.optional(),
  status: libraryStatusSchema.optional(),
  inWatchlist: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
  q: z.string().trim().max(200).optional(),
  minRating: z.coerce.number().min(0).max(10).optional(),
  unrated: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
  releaseYear: z.coerce.number().int().min(1870).max(2100).optional(),
  sort: librarySortSchema.default("updated_desc"),
});
export type LibraryListQuery = z.infer<typeof libraryListQuerySchema>;

export const paginatedLibraryResponseSchema = z.object({
  items: z.array(libraryEntrySchema),
  pagination: paginationMetaSchema,
});
export type PaginatedLibraryResponse = z.infer<typeof paginatedLibraryResponseSchema>;
