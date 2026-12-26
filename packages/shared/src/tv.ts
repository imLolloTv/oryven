import { z } from "zod";
import { playbackProgressSummarySchema } from "./activity.ts";
import { catalogItemSchema } from "./catalog.ts";
import { tvShowCreatorSchema } from "./discover.ts";
import { libraryEntrySchema } from "./library.ts";
import { movieGenreSchema, moviePersonCreditSchema } from "./movies.ts";

export const tvShowMetadataSchema = z.object({
  firstAirDate: z.string().nullable(),
  lastAirDate: z.string().nullable(),
  numberOfSeasons: z.number().int().nonnegative().nullable(),
  numberOfEpisodes: z.number().int().nonnegative().nullable(),
  episodeRunTimeMinutes: z.number().int().positive().nullable(),
  status: z.string().nullable(),
  tagline: z.string().nullable(),
  inProduction: z.boolean(),
});
export type TvShowMetadata = z.infer<typeof tvShowMetadataSchema>;

export const tvSeasonSummarySchema = z.object({
  id: z.string().uuid(),
  seasonNumber: z.number().int().nonnegative(),
  name: z.string(),
  overview: z.string().nullable(),
  airDate: z.string().nullable(),
  posterUrl: z.string().nullable(),
  episodeCount: z.number().int().nonnegative(),
  synced: z.boolean(),
  watchedEpisodes: z.number().int().nonnegative(),
  ignored: z.boolean().optional(),
  ignoredEpisodes: z.number().int().nonnegative().optional(),
});
export type TvSeasonSummary = z.infer<typeof tvSeasonSummarySchema>;

export const tvEpisodeSchema = z.object({
  id: z.string().uuid(),
  seasonId: z.string().uuid(),
  seasonNumber: z.number().int().nonnegative(),
  episodeNumber: z.number().int().positive(),
  name: z.string(),
  overview: z.string().nullable(),
  airDate: z.string().nullable(),
  runtimeMinutes: z.number().int().nullable(),
  stillUrl: z.string().nullable(),
  watchCount: z.number().int().nonnegative(),
  lastWatchedAt: z.string().nullable(),
  playbackProgress: playbackProgressSummarySchema.nullable().optional(),
  ignored: z.boolean().optional(),
});
export type TvEpisode = z.infer<typeof tvEpisodeSchema>;

export const tvProgressNextEpisodeSchema = z.object({
  id: z.string().uuid().nullable(),
  seasonNumber: z.number().int().positive(),
  episodeNumber: z.number().int().positive(),
  name: z.string(),
  airDate: z.string().nullable(),
  stillUrl: z.string().nullable(),
});
export type TvProgressNextEpisode = z.infer<typeof tvProgressNextEpisodeSchema>;

export const tvProgressSummarySchema = z.object({
  watchedRegularEpisodes: z.number().int().nonnegative(),
  totalRegularEpisodes: z.number().int().nonnegative(),
  completionPercentage: z.number().int().min(0).max(100),
  nextEpisode: tvProgressNextEpisodeSchema.nullable(),
  upcomingEpisode: tvProgressNextEpisodeSchema.nullable().optional(),
  totalWatchCount: z.number().int().nonnegative().optional(),
});
export type TvProgressSummary = z.infer<typeof tvProgressSummarySchema>;

export const tvShowDetailResponseSchema = z.object({
  item: catalogItemSchema,
  tvDetails: tvShowMetadataSchema,
  genres: z.array(movieGenreSchema),
  creators: z.array(tvShowCreatorSchema),
  cast: z.array(moviePersonCreditSchema),
  seasons: z.array(tvSeasonSummarySchema),
  libraryEntry: libraryEntrySchema.nullable(),
  progress: tvProgressSummarySchema,
  attribution: z.string(),
});
export type TvShowDetailResponse = z.infer<typeof tvShowDetailResponseSchema>;

export const tvSeasonDetailResponseSchema = z.object({
  mediaItemId: z.string().uuid(),
  season: tvSeasonSummarySchema,
  episodes: z.array(tvEpisodeSchema),
  attribution: z.string(),
});
export type TvSeasonDetailResponse = z.infer<typeof tvSeasonDetailResponseSchema>;

export const markSeasonWatchedInputSchema = z
  .object({
    watchedAt: z.string().datetime({ offset: true }).nullable().optional(),
    dateUnknown: z.boolean().optional(),
    watchedTimeKnown: z.boolean().optional(),
    forceRewatch: z.boolean().default(false),
    notes: z.string().max(10_000).nullable().optional(),
  })
  .strict()
  .transform((input) => {
    const isUnknown = input.dateUnknown === true || input.watchedAt === null;
    return {
      ...input,
      dateUnknown: isUnknown,
      watchedAt: isUnknown ? null : (input.watchedAt ?? new Date().toISOString()),
      watchedTimeKnown: isUnknown ? false : (input.watchedTimeKnown ?? true),
    };
  });
export type MarkSeasonWatchedInput = z.infer<typeof markSeasonWatchedInputSchema>;

export const setTvIgnoreInputSchema = z.object({
  ignored: z.boolean(),
});
export type SetTvIgnoreInput = z.infer<typeof setTvIgnoreInputSchema>;

export const tvEpisodeIgnoreResponseSchema = z.object({
  mediaItemId: z.string().uuid(),
  episodeId: z.string().uuid(),
  seasonNumber: z.number().int().nonnegative(),
  ignored: z.boolean(),
});
export type TvEpisodeIgnoreResponse = z.infer<typeof tvEpisodeIgnoreResponseSchema>;
