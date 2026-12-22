import { z } from "zod";
import { paginationMetaSchema } from "./api.ts";
import { movieGenreSchema, moviePersonCreditSchema } from "./movies.ts";

export const discoverMediaTypeFilterSchema = z.enum(["all", "movie", "tv_show"]);
export type DiscoverMediaTypeFilter = z.infer<typeof discoverMediaTypeFilterSchema>;

export const discoverSearchQuerySchema = z.object({
  q: z.string().trim().min(1, "Search query is required").max(200),
  type: discoverMediaTypeFilterSchema.default("all"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z
    .string()
    .regex(/^\d+:\d+$/)
    .max(20)
    .optional(),
  year: z.coerce.number().int().min(1874).max(2100).optional(),
});
export type DiscoverSearchQuery = z.infer<typeof discoverSearchQuerySchema>;

export const discoverTrendingQuerySchema = z.object({
  type: discoverMediaTypeFilterSchema.default("all"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z
    .string()
    .regex(/^\d+:\d+$/)
    .max(20)
    .optional(),
});
export type DiscoverTrendingQuery = z.infer<typeof discoverTrendingQuerySchema>;

export const discoverItemSchema = z.object({
  tmdbId: z.string(),
  mediaType: z.enum(["movie", "tv_show"]),
  title: z.string(),
  originalTitle: z.string().nullable(),
  overview: z.string().nullable(),
  releaseDate: z.string().nullable(),
  posterUrl: z.string().nullable(),
  backdropUrl: z.string().nullable(),
  voteAverage: z.number().nullable(),
  localMediaItemId: z.string().uuid().nullable(),
});
export type DiscoverItem = z.infer<typeof discoverItemSchema>;

export const discoverSearchResponseSchema = z.object({
  items: z.array(discoverItemSchema),
  pagination: paginationMetaSchema,
  attribution: z.string(),
  nextCursor: z.string().nullable().optional(),
});
export type DiscoverSearchResponse = z.infer<typeof discoverSearchResponseSchema>;

export const tvShowCreatorSchema = z.object({
  name: z.string(),
  profileUrl: z.string().nullable(),
});
export type TvShowCreator = z.infer<typeof tvShowCreatorSchema>;

export const tmdbTvShowPreviewSchema = z.object({
  tmdbId: z.string(),
  title: z.string(),
  originalTitle: z.string().nullable(),
  overview: z.string().nullable(),
  firstAirDate: z.string().nullable(),
  lastAirDate: z.string().nullable(),
  numberOfSeasons: z.number().int().nonnegative().nullable(),
  numberOfEpisodes: z.number().int().nonnegative().nullable(),
  episodeRunTimeMinutes: z.number().int().positive().nullable(),
  tagline: z.string().nullable(),
  status: z.string().nullable(),
  posterUrl: z.string().nullable(),
  backdropUrl: z.string().nullable(),
  voteAverage: z.number().nullable(),
  networks: z.array(z.string()),
  genres: z.array(movieGenreSchema),
  creators: z.array(tvShowCreatorSchema),
  cast: z.array(moviePersonCreditSchema),
  localMediaItemId: z.string().uuid().nullable(),
  attribution: z.string(),
});
export type TmdbTvShowPreview = z.infer<typeof tmdbTvShowPreviewSchema>;
