import { z } from "zod";
import { libraryStatusSchema, mediaTypeSchema } from "./media.ts";

export const calendarReleaseItemSchema = z.object({
  id: z.string(),
  date: z.string(),
  mediaType: mediaTypeSchema,
  mediaItemId: z.string().uuid(),
  title: z.string(),
  posterUrl: z.string().nullable(),
  episodeLabel: z.string().nullable(),
  episodeTitle: z.string().nullable(),
  libraryStatus: libraryStatusSchema,
});
export type CalendarReleaseItem = z.infer<typeof calendarReleaseItemSchema>;

export const calendarResponseSchema = z.object({
  from: z.string(),
  to: z.string(),
  items: z.array(calendarReleaseItemSchema),
});
export type CalendarResponse = z.infer<typeof calendarResponseSchema>;

export const mediaRecommendationSchema = z.object({
  tmdbId: z.string(),
  mediaType: z.enum(["movie", "tv_show"]),
  title: z.string(),
  releaseDate: z.string().nullable(),
  posterUrl: z.string().nullable(),
  voteAverage: z.number().nullable(),
});
export type MediaRecommendation = z.infer<typeof mediaRecommendationSchema>;

export const mediaImageAssetSchema = z.object({
  url: z.string(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  aspectRatio: z.number().nullable(),
  kind: z.enum(["poster", "backdrop"]),
});
export type MediaImageAsset = z.infer<typeof mediaImageAssetSchema>;

export const mediaExtrasResponseSchema = z.object({
  recommendations: z.array(mediaRecommendationSchema),
  posters: z.array(mediaImageAssetSchema),
  backdrops: z.array(mediaImageAssetSchema),
  attribution: z.string(),
});
export type MediaExtrasResponse = z.infer<typeof mediaExtrasResponseSchema>;
