import { z } from "zod";
import { paginationMetaSchema } from "./api.ts";
import { catalogItemSchema } from "./catalog.ts";
import { libraryEntrySchema } from "./library.ts";

export const TMDB_ATTRIBUTION_TEXT =
  "This product uses the TMDB API but is not endorsed or certified by TMDB." as const;

export const tmdbSearchQuerySchema = z.object({
  q: z.string().trim().min(1, "Search query is required").max(200),
  page: z.coerce.number().int().min(1).max(500).default(1),
  year: z.coerce.number().int().min(1874).max(2100).optional(),
});
export type TmdbSearchQuery = z.infer<typeof tmdbSearchQuerySchema>;

export const tmdbMovieSearchResultSchema = z.object({
  tmdbId: z.string(),
  title: z.string(),
  originalTitle: z.string().nullable(),
  overview: z.string().nullable(),
  releaseDate: z.string().nullable(),
  posterUrl: z.string().nullable(),
  backdropUrl: z.string().nullable(),
  voteAverage: z.number().nullable(),
  localMediaItemId: z.string().uuid().nullable(),
});
export type TmdbMovieSearchResult = z.infer<typeof tmdbMovieSearchResultSchema>;

export const tmdbSearchResponseSchema = z.object({
  items: z.array(tmdbMovieSearchResultSchema),
  pagination: paginationMetaSchema,
  attribution: z.string(),
});
export type TmdbSearchResponse = z.infer<typeof tmdbSearchResponseSchema>;

export const moviePersonCreditSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string(),
  role: z.enum(["cast", "director"]),
  characterName: z.string().nullable(),
  profileUrl: z.string().nullable(),
  orderIndex: z.number().int().nonnegative(),
});
export type MoviePersonCredit = z.infer<typeof moviePersonCreditSchema>;

export const movieGenreSchema = z.object({
  slug: z.string(),
  name: z.string(),
});
export type MovieGenre = z.infer<typeof movieGenreSchema>;

export const movieActivitySummarySchema = z.object({
  id: z.string().uuid(),
  watchedAt: z.string().nullable(),
  watchedTimeKnown: z.boolean().optional(),
  isRewatch: z.boolean(),
  notes: z.string().nullable(),
  source: z.string().nullable().optional(),
  createdAt: z.string(),
});

export const tmdbMoviePreviewSchema = z.object({
  tmdbId: z.string(),
  imdbId: z.string().nullable(),
  title: z.string(),
  originalTitle: z.string().nullable(),
  overview: z.string().nullable(),
  releaseDate: z.string().nullable(),
  runtimeMinutes: z.number().int().nullable(),
  tagline: z.string().nullable(),
  status: z.string().nullable(),
  posterUrl: z.string().nullable(),
  backdropUrl: z.string().nullable(),
  genres: z.array(movieGenreSchema),
  directors: z.array(moviePersonCreditSchema),
  cast: z.array(moviePersonCreditSchema),
  localMediaItemId: z.string().uuid().nullable(),
  attribution: z.string(),
});
export type TmdbMoviePreview = z.infer<typeof tmdbMoviePreviewSchema>;

export const movieDetailResponseSchema = z.object({
  item: catalogItemSchema,
  genres: z.array(movieGenreSchema),
  directors: z.array(moviePersonCreditSchema),
  cast: z.array(moviePersonCreditSchema),
  libraryEntry: libraryEntrySchema.nullable(),
  watchCount: z.number().int().nonnegative(),
  recentActivities: z.array(movieActivitySummarySchema),
  attribution: z.string(),
});
export type MovieDetailResponse = z.infer<typeof movieDetailResponseSchema>;
