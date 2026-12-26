import { z } from "zod";
import { libraryStatusSchema, mediaTypeSchema } from "./media.ts";

export const goalMetricSchema = z.enum(["movies_watched", "episodes_watched", "hours_watched"]);
export type GoalMetric = z.infer<typeof goalMetricSchema>;

export const goalPeriodSchema = z.enum(["monthly", "yearly"]);
export type GoalPeriod = z.infer<typeof goalPeriodSchema>;

export const createGoalSchema = z
  .object({
    title: z.string().trim().min(1, "Goal title is required").max(128),
    metric: goalMetricSchema,
    period: goalPeriodSchema,
    targetValue: z.number().int().min(1).max(100_000),
    periodYear: z.number().int().min(2000).max(2100),
    periodMonth: z.number().int().min(1).max(12).nullable().optional(),
  })
  .strict();
export type CreateGoalInput = z.infer<typeof createGoalSchema>;

export const updateGoalSchema = z
  .object({
    title: z.string().trim().min(1).max(128).optional(),
    targetValue: z.number().int().min(1).max(100_000).optional(),
  })
  .strict();
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;

export const goalProgressSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  metric: goalMetricSchema,
  period: goalPeriodSchema,
  targetValue: z.number().int().positive(),
  currentValue: z.number().nonnegative(),
  completionPercentage: z.number().int().min(0).max(100),
  periodYear: z.number().int(),
  periodMonth: z.number().int().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type GoalProgress = z.infer<typeof goalProgressSchema>;

export const goalListResponseSchema = z.object({
  items: z.array(goalProgressSchema),
});
export type GoalListResponse = z.infer<typeof goalListResponseSchema>;

export const statisticsRangeSchema = z.enum(["all", "7d", "30d", "90d", "365d", "custom"]);
export type StatisticsRange = z.infer<typeof statisticsRangeSchema>;

export const statisticsQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  range: statisticsRangeSchema.optional(),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  compare: z
    .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
    .transform((v) => v === true || v === "true" || v === "1")
    .optional(),
  tz: z.string().trim().min(1).max(64).optional(),
});
export type StatisticsQuery = z.input<typeof statisticsQuerySchema>;

export const statisticsGenreBucketSchema = z.object({
  slug: z.string(),
  name: z.string(),
  watchCount: z.number().int().nonnegative(),
  minutesWatched: z.number().int().nonnegative(),
});

export const statisticsMonthlyBucketSchema = z.object({
  month: z.string(), // YYYY-MM
  moviesWatched: z.number().int().nonnegative(),
  episodesWatched: z.number().int().nonnegative(),
  rewatches: z.number().int().nonnegative(),
  minutesWatched: z.number().int().nonnegative(),
});

export const statisticsDailyActivityBucketSchema = z.object({
  date: z.string(), // YYYY-MM-DD
  watches: z.number().int().nonnegative(),
  minutes: z.number().int().nonnegative(),
});
export type StatisticsDailyActivityBucket = z.infer<typeof statisticsDailyActivityBucketSchema>;

export const statisticsTimeOfDayBucketSchema = z.object({
  bucket: z.enum(["night", "morning", "afternoon", "evening"]),
  label: z.string(),
  hourRange: z.string(),
  watches: z.number().int().nonnegative(),
  minutes: z.number().int().nonnegative(),
});
export type StatisticsTimeOfDayBucket = z.infer<typeof statisticsTimeOfDayBucketSchema>;

export const statisticsComparisonSchema = z.object({
  previousFrom: z.string(),
  previousTo: z.string(),
  totalWatches: z.number().int().nonnegative(),
  totalMinutes: z.number().int().nonnegative(),
  movieWatches: z.number().int().nonnegative(),
  episodeWatches: z.number().int().nonnegative(),
  rewatches: z.number().int().nonnegative(),
  deltaWatchesPct: z.number().nullable(),
  deltaMinutesPct: z.number().nullable(),
});
export type StatisticsComparison = z.infer<typeof statisticsComparisonSchema>;

export const statisticsRankedTitleSchema = z.object({
  mediaItemId: z.string().uuid(),
  title: z.string(),
  mediaType: z.string(),
  posterUrl: z.string().nullable(),
  watches: z.number().int().nonnegative(),
  minutes: z.number().int().nonnegative(),
  rewatches: z.number().int().nonnegative(),
});

export const statisticsTopRatedTitleSchema = z.object({
  mediaItemId: z.string().uuid(),
  title: z.string(),
  mediaType: z.string(),
  posterUrl: z.string().nullable(),
  rating: z.number(),
});

export const statisticsContributingRecordSchema = z.object({
  id: z.string().uuid(),
  mediaItemId: z.string().uuid(),
  title: z.string(),
  mediaType: z.string(),
  watchedAt: z.string().nullable(),
  isRewatch: z.boolean(),
  minutes: z.number().int().nonnegative(),
  missingRuntime: z.boolean(),
  seasonNumber: z.number().int().nullable(),
  episodeNumber: z.number().int().nullable(),
});

export const statisticsUnknownDateBucketSchema = z.object({
  watches: z.number().int().nonnegative(),
  movieWatches: z.number().int().nonnegative(),
  episodeWatches: z.number().int().nonnegative(),
  rewatches: z.number().int().nonnegative(),
  minutes: z.number().int().nonnegative(),
});
export type StatisticsUnknownDateBucket = z.infer<typeof statisticsUnknownDateBucketSchema>;

export const statisticsOverviewResponseSchema = z.object({
  year: z.number().int().nullable(),
  period: z
    .object({
      range: z.string(),
      from: z.string().nullable(),
      to: z.string().nullable(),
    })
    .optional(),
  comparison: statisticsComparisonSchema.nullable().optional(),
  unknownDate: statisticsUnknownDateBucketSchema.optional(),
  watchTime: z.object({
    totalMinutes: z.number().int().nonnegative(),
    movieMinutes: z.number().int().nonnegative(),
    tvMinutes: z.number().int().nonnegative(),
    missingRuntimeEvents: z.number().int().nonnegative(),
    unknownDateMinutes: z.number().int().nonnegative().optional(),
  }),
  counts: z.object({
    totalWatches: z.number().int().nonnegative(),
    movieWatches: z.number().int().nonnegative(),
    episodeWatches: z.number().int().nonnegative(),
    rewatches: z.number().int().nonnegative(),
    unknownDateWatches: z.number().int().nonnegative().optional(),
    uniqueMoviesWatched: z.number().int().nonnegative(),
    uniqueShowsWatched: z.number().int().nonnegative(),
    completedSeasons: z.number().int().nonnegative(),
    libraryMovies: z.number().int().nonnegative(),
    libraryTvShows: z.number().int().nonnegative(),
    watchlistCount: z.number().int().nonnegative(),
    averageRating: z.number().nullable(),
  }),
  streaks: z.object({
    currentStreakDays: z.number().int().nonnegative(),
    longestStreakDays: z.number().int().nonnegative(),
    activeDays: z.number().int().nonnegative(),
    lastWatchDate: z.string().nullable(),
  }),
  topGenres: z.array(statisticsGenreBucketSchema),
  monthlyTimeline: z.array(statisticsMonthlyBucketSchema),
  dailyActivity: z.array(statisticsDailyActivityBucketSchema).optional(),
  timeOfDay: z.array(statisticsTimeOfDayBucketSchema).optional(),
  rankings: z
    .object({
      mostWatchedTitles: z.array(statisticsRankedTitleSchema),
      topRatedTitles: z.array(statisticsTopRatedTitleSchema),
    })
    .optional(),
  contributingRecords: z.array(statisticsContributingRecordSchema).optional(),
  goals: z.array(goalProgressSchema),
});
export type StatisticsOverviewResponse = z.infer<typeof statisticsOverviewResponseSchema>;

export const portableExportResponseSchema = z.object({
  schemaVersion: z.literal("1.0"),
  exportedAt: z.string(),
  user: z.object({
    id: z.string().uuid(),
    username: z.string(),
    displayName: z.string().nullable(),
  }),
  library: z.array(
    z.object({
      mediaType: mediaTypeSchema,
      title: z.string(),
      releaseDate: z.string().nullable(),
      externalIds: z.array(
        z.object({
          provider: z.string(),
          namespace: z.string(),
          externalId: z.string(),
        }),
      ),
      status: libraryStatusSchema,
      inWatchlist: z.boolean(),
      rating: z.number().nullable(),
      notes: z.string().nullable(),
      createdAt: z.string(),
      updatedAt: z.string(),
    }),
  ),
  activity: z.array(
    z.object({
      mediaType: mediaTypeSchema,
      title: z.string(),
      externalIds: z.array(
        z.object({
          provider: z.string(),
          namespace: z.string(),
          externalId: z.string(),
        }),
      ),
      episode: z
        .object({
          seasonNumber: z.number().int().nonnegative(),
          episodeNumber: z.number().int().positive(),
          name: z.string(),
        })
        .nullable(),
      watchedAt: z.string().nullable(),
      watchedTimeKnown: z.boolean().optional(),
      isRewatch: z.boolean(),
      source: z.string().nullable().optional(),
      notes: z.string().nullable(),
      idempotencyKey: z.string().nullable(),
    }),
  ),
  collections: z.array(
    z.object({
      name: z.string(),
      description: z.string().nullable(),
      visibility: z.string(),
      items: z.array(
        z.object({
          position: z.number().int().nonnegative(),
          mediaType: mediaTypeSchema,
          title: z.string(),
          notes: z.string().nullable(),
          externalIds: z.array(
            z.object({
              provider: z.string(),
              namespace: z.string(),
              externalId: z.string(),
            }),
          ),
        }),
      ),
    }),
  ),
  goals: z.array(
    z.object({
      title: z.string(),
      metric: goalMetricSchema,
      period: goalPeriodSchema,
      targetValue: z.number().int().positive(),
      periodYear: z.number().int(),
      periodMonth: z.number().int().nullable(),
    }),
  ),
  tvIgnores: z
    .array(
      z.object({
        mediaType: mediaTypeSchema,
        title: z.string(),
        externalIds: z.array(
          z.object({
            provider: z.string(),
            namespace: z.string(),
            externalId: z.string(),
          }),
        ),
        seasonNumber: z.number().int().nonnegative(),
        episodeNumber: z.number().int().positive().nullable(),
      }),
    )
    .optional(),
  playbackProgress: z
    .array(
      z.object({
        mediaType: mediaTypeSchema,
        title: z.string(),
        externalIds: z.array(
          z.object({
            provider: z.string(),
            namespace: z.string(),
            externalId: z.string(),
          }),
        ),
        episode: z
          .object({
            seasonNumber: z.number().int().nonnegative(),
            episodeNumber: z.number().int().positive(),
          })
          .nullable(),
        positionSeconds: z.number().int().nonnegative(),
        durationSeconds: z.number().int().positive().nullable(),
        progressPercent: z.number().int().min(0).max(100),
      }),
    )
    .optional(),
  reviews: z
    .array(
      z.object({
        mediaType: mediaTypeSchema,
        title: z.string(),
        externalIds: z.array(
          z.object({
            provider: z.string(),
            namespace: z.string(),
            externalId: z.string(),
          }),
        ),
        rating: z.number().min(0).max(10).nullable(),
        body: z.string().nullable(),
        containsSpoilers: z.boolean(),
        visibility: z.enum(["private", "friends", "followers", "community"]),
        createdAt: z.string().datetime(),
        updatedAt: z.string().datetime(),
      }),
    )
    .optional(),
});
export type PortableExportResponse = z.infer<typeof portableExportResponseSchema>;
