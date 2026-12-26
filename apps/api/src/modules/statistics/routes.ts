import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  mediaActivity,
  mediaGenres,
  mediaItemGenres,
  mediaItems,
  movieDetails,
  type OryvenDatabase,
  tvEpisodes,
  tvSeasons,
  tvShowDetails,
  type UserGoalRow,
  userGoals,
  userMedia,
  userTvIgnores,
  withUserContext,
} from "@oryven/database";
import {
  apiErrorSchema,
  createGoalSchema,
  type GoalProgress,
  goalListResponseSchema,
  goalProgressSchema,
  statisticsOverviewResponseSchema,
  statisticsQuerySchema,
  updateGoalSchema,
} from "@oryven/shared";
import { and, desc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";
import {
  type AnalyticsActivityEvent,
  computeMostWatchedRankings,
  computePeriodComparison,
  computeTimeOfDayDistribution,
  computeUnknownDateBucket,
  formatDateKeyInTimeZone,
  formatMonthKeyInTimeZone,
  partitionActivitiesByWindow,
  resolveSafeTimeZone,
  resolveStatisticsWindow,
} from "./analytics.ts";

export interface StatisticsRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
}

interface ActivityStatRow {
  activityId: string;
  mediaItemId: string;
  title: string;
  posterUrl: string | null;
  mediaType: string;
  tvEpisodeId: string | null;
  watchedAt: Date | null;
  isRewatch: boolean;
  movieRuntime: number | null;
  episodeRuntime: number | null;
  showEpisodeRuntime: number | null;
  episodeSeasonNumber: number | null;
  episodeNumber: number | null;
}

function resolveActivityMinutes(row: ActivityStatRow): { minutes: number; missing: boolean } {
  if (row.mediaType === "tv_show" || row.tvEpisodeId !== null) {
    const runtime = row.episodeRuntime ?? row.showEpisodeRuntime;
    return runtime && runtime > 0
      ? { minutes: runtime, missing: false }
      : { minutes: 0, missing: true };
  }
  return row.movieRuntime && row.movieRuntime > 0
    ? { minutes: row.movieRuntime, missing: false }
    : { minutes: 0, missing: true };
}

function computeStreaks(
  dates: Date[],
  timeZone = "UTC",
): {
  currentStreakDays: number;
  longestStreakDays: number;
  activeDays: number;
  lastWatchDate: string | null;
} {
  if (dates.length === 0) {
    return { currentStreakDays: 0, longestStreakDays: 0, activeDays: 0, lastWatchDate: null };
  }

  const uniqueDays = Array.from(
    new Set(dates.map((d) => formatDateKeyInTimeZone(d, timeZone))),
  ).sort();
  const dayMs = 86_400_000;
  let longest = 1;
  let running = 1;

  for (let i = 1; i < uniqueDays.length; i++) {
    const prev = Date.parse(`${uniqueDays[i - 1]}T00:00:00Z`);
    const curr = Date.parse(`${uniqueDays[i]}T00:00:00Z`);
    if (curr - prev === dayMs) {
      running += 1;
      if (running > longest) longest = running;
    } else {
      running = 1;
    }
  }

  const todayKey = formatDateKeyInTimeZone(new Date(), timeZone);
  const yesterdayKey = formatDateKeyInTimeZone(new Date(Date.now() - dayMs), timeZone);
  const lastDay = uniqueDays[uniqueDays.length - 1] ?? null;
  let currentStreak = 0;

  if (lastDay === todayKey || lastDay === yesterdayKey) {
    currentStreak = 1;
    for (let i = uniqueDays.length - 1; i > 0; i--) {
      const prev = Date.parse(`${uniqueDays[i - 1]}T00:00:00Z`);
      const curr = Date.parse(`${uniqueDays[i]}T00:00:00Z`);
      if (curr - prev === dayMs) {
        currentStreak += 1;
      } else {
        break;
      }
    }
  }

  return {
    currentStreakDays: currentStreak,
    longestStreakDays: longest,
    activeDays: uniqueDays.length,
    lastWatchDate: lastDay,
  };
}

function evaluateGoalProgress(goal: UserGoalRow, activities: ActivityStatRow[]): GoalProgress {
  const matching = activities.filter((row) => {
    if (!row.watchedAt) return false;
    const y = row.watchedAt.getUTCFullYear();
    const m = row.watchedAt.getUTCMonth() + 1;
    if (y !== goal.periodYear) return false;
    if (goal.period === "monthly" && goal.periodMonth !== null && m !== goal.periodMonth) {
      return false;
    }
    return true;
  });

  let currentValue = 0;
  if (goal.metric === "movies_watched") {
    currentValue = matching.filter((r) => r.mediaType === "movie" && r.tvEpisodeId === null).length;
  } else if (goal.metric === "episodes_watched") {
    currentValue = matching.filter(
      (r) => r.tvEpisodeId !== null || r.mediaType === "tv_show",
    ).length;
  } else {
    const totalMinutes = matching.reduce(
      (acc, row) => acc + resolveActivityMinutes(row).minutes,
      0,
    );
    currentValue = Math.round((totalMinutes / 60) * 10) / 10;
  }

  const pct =
    goal.targetValue > 0 ? Math.min(100, Math.round((currentValue / goal.targetValue) * 100)) : 0;

  return {
    id: goal.id,
    title: goal.title,
    metric:
      goal.metric === "episodes_watched" || goal.metric === "hours_watched"
        ? goal.metric
        : "movies_watched",
    period: goal.period === "monthly" ? "monthly" : "yearly",
    targetValue: goal.targetValue,
    currentValue,
    completionPercentage: pct,
    periodYear: goal.periodYear,
    periodMonth: goal.periodMonth,
    createdAt: goal.createdAt.toISOString(),
    updatedAt: goal.updatedAt.toISOString(),
  };
}

async function fetchUserActivityStatRows(
  tx: Parameters<Parameters<OryvenDatabase["transaction"]>[0]>[0],
  userId: string,
  bounds?: { from?: Date | null; to?: Date | null },
): Promise<ActivityStatRow[]> {
  const filters = [eq(mediaActivity.userId, userId)];
  if (bounds?.from && bounds?.to) {
    const datedOrUnknown = or(
      isNull(mediaActivity.watchedAt),
      and(gte(mediaActivity.watchedAt, bounds.from), lte(mediaActivity.watchedAt, bounds.to)),
    );
    if (datedOrUnknown) filters.push(datedOrUnknown);
  } else if (bounds?.from) {
    const datedOrUnknown = or(
      isNull(mediaActivity.watchedAt),
      gte(mediaActivity.watchedAt, bounds.from),
    );
    if (datedOrUnknown) filters.push(datedOrUnknown);
  } else if (bounds?.to) {
    const datedOrUnknown = or(
      isNull(mediaActivity.watchedAt),
      lte(mediaActivity.watchedAt, bounds.to),
    );
    if (datedOrUnknown) filters.push(datedOrUnknown);
  }
  return tx
    .select({
      activityId: mediaActivity.id,
      mediaItemId: mediaActivity.mediaItemId,
      title: mediaItems.title,
      posterUrl: mediaItems.posterUrl,
      mediaType: mediaItems.mediaType,
      tvEpisodeId: mediaActivity.tvEpisodeId,
      watchedAt: mediaActivity.watchedAt,
      isRewatch: mediaActivity.isRewatch,
      movieRuntime: movieDetails.runtimeMinutes,
      episodeRuntime: tvEpisodes.runtimeMinutes,
      showEpisodeRuntime: tvShowDetails.episodeRunTimeMinutes,
      episodeSeasonNumber: tvEpisodes.seasonNumber,
      episodeNumber: tvEpisodes.episodeNumber,
    })
    .from(mediaActivity)
    .innerJoin(mediaItems, eq(mediaActivity.mediaItemId, mediaItems.id))
    .leftJoin(movieDetails, eq(mediaItems.id, movieDetails.mediaItemId))
    .leftJoin(tvEpisodes, eq(mediaActivity.tvEpisodeId, tvEpisodes.id))
    .leftJoin(tvShowDetails, eq(mediaItems.id, tvShowDetails.mediaItemId))
    .where(and(...filters));
}

/**
 * Personal consumption statistics & goals (PD-040).
 * Strictly isolated per authenticated user via PostgreSQL RLS (`withUserContext`).
 */
export function registerStatisticsRoutes(
  app: OpenAPIHono<AppEnv>,
  deps: StatisticsRoutesDeps,
): void {
  app.use("/api/v1/statistics", deps.requireAuth);
  app.use("/api/v1/statistics/*", deps.requireAuth);

  const getStatisticsRoute = createRoute({
    method: "get",
    path: "/api/v1/statistics",
    tags: ["Statistics"],
    summary: "Compute personal watch time, genres, monthly timeline, streaks, and goals",
    request: {
      query: statisticsQuerySchema,
    },
    responses: {
      200: {
        description: "Personal consumption statistics overview",
        content: { "application/json": { schema: statisticsOverviewResponseSchema } },
      },
      401: {
        description: "Authentication required",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(getStatisticsRoute, async (c) => {
    const auth = getAuthContext(c);
    const { year, range, from, to, compare, tz } = c.req.valid("query");
    const timeZone = resolveSafeTimeZone(tz ?? c.req.header("x-timezone") ?? process.env.TZ);
    const window = resolveStatisticsWindow({ year, range, from, to });

    const overview = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [libraryRows, goalRows] = await Promise.all([
        tx
          .select({
            mediaItemId: userMedia.mediaItemId,
            title: mediaItems.title,
            posterUrl: mediaItems.posterUrl,
            mediaType: mediaItems.mediaType,
            inWatchlist: userMedia.inWatchlist,
            rating: userMedia.rating,
          })
          .from(userMedia)
          .innerJoin(mediaItems, eq(userMedia.mediaItemId, mediaItems.id))
          .where(eq(userMedia.userId, auth.user.id)),
        tx
          .select()
          .from(userGoals)
          .where(eq(userGoals.userId, auth.user.id))
          .orderBy(desc(userGoals.periodYear), desc(userGoals.createdAt)),
      ]);

      const { from: winFrom, to: winTo, previousFrom, previousTo } = window;
      // Push date window bounds into SQL when possible (#224), expanding to cover comparison
      // period and any active goals so all metrics remain 100% identical.
      let sqlFrom: Date | null = winFrom ?? null;
      let sqlTo: Date | null = winTo ?? null;
      if (sqlFrom && sqlTo) {
        if (compare && previousFrom && previousTo) {
          if (previousFrom < sqlFrom) sqlFrom = previousFrom;
          if (previousTo > sqlTo) sqlTo = previousTo;
        }
        for (const goal of goalRows) {
          if (goal.periodYear === null) {
            sqlFrom = null;
            sqlTo = null;
            break;
          }
          const gStart = new Date(Date.UTC(goal.periodYear, 0, 1, 0, 0, 0, 0));
          const gEnd = new Date(Date.UTC(goal.periodYear, 11, 31, 23, 59, 59, 999));
          if (gStart < sqlFrom) sqlFrom = gStart;
          if (gEnd > sqlTo) sqlTo = gEnd;
        }
      }

      const allActivities = await fetchUserActivityStatRows(
        tx,
        auth.user.id,
        sqlFrom && sqlTo ? { from: sqlFrom, to: sqlTo } : undefined,
      );
      const { scoped: scopedActivities, unknownDate: unknownDateActivities } =
        partitionActivitiesByWindow(allActivities, window);

      const toAnalyticsEvent = (row: ActivityStatRow): AnalyticsActivityEvent => ({
        mediaItemId: row.mediaItemId,
        title: row.title,
        mediaType: row.mediaType,
        posterUrl: row.posterUrl,
        watchedAt: row.watchedAt,
        isRewatch: row.isRewatch,
        minutes: resolveActivityMinutes(row).minutes,
        isEpisode: row.mediaType === "tv_show" || row.tvEpisodeId !== null,
      });

      const scopedAnalyticsEvents = scopedActivities.map(toAnalyticsEvent);
      const unknownDateBucket = computeUnknownDateBucket(
        unknownDateActivities.map(toAnalyticsEvent),
      );
      const comparison =
        compare && previousFrom && previousTo
          ? computePeriodComparison({
              currentEvents: scopedAnalyticsEvents,
              previousEvents: allActivities
                .filter(
                  (row) =>
                    row.watchedAt !== null &&
                    row.watchedAt >= previousFrom &&
                    row.watchedAt <= previousTo,
                )
                .map(toAnalyticsEvent),
              previousFrom,
              previousTo,
            })
          : null;

      let movieMinutes = 0;
      let tvMinutes = 0;
      let missingRuntimeEvents = 0;
      const unknownDateWatches = unknownDateBucket.watches;
      const unknownDateMinutes = unknownDateBucket.minutes;
      let movieWatches = 0;
      let episodeWatches = 0;
      let rewatches = 0;

      const uniqueMovies = new Set<string>();
      const uniqueShows = new Set<string>();
      const watchedEpisodesByShowSeason = new Map<string, Set<string>>();
      const mediaWatchStats = new Map<string, { watches: number; minutes: number }>();
      const monthlyMap = new Map<
        string,
        {
          moviesWatched: number;
          episodesWatched: number;
          rewatches: number;
          minutesWatched: number;
        }
      >();

      for (const row of scopedActivities) {
        const { minutes, missing } = resolveActivityMinutes(row);
        if (missing) missingRuntimeEvents += 1;
        if (row.isRewatch) rewatches += 1;

        const monthKey = row.watchedAt ? formatMonthKeyInTimeZone(row.watchedAt, timeZone) : null;
        const monthBucket = monthKey
          ? (monthlyMap.get(monthKey) ?? {
              moviesWatched: 0,
              episodesWatched: 0,
              rewatches: 0,
              minutesWatched: 0,
            })
          : null;
        if (monthBucket) {
          monthBucket.minutesWatched += minutes;
          if (row.isRewatch) monthBucket.rewatches += 1;
        }

        if (row.mediaType === "tv_show" || row.tvEpisodeId !== null) {
          episodeWatches += 1;
          tvMinutes += minutes;
          uniqueShows.add(row.mediaItemId);
          if (monthBucket) monthBucket.episodesWatched += 1;
          if (row.tvEpisodeId && row.episodeSeasonNumber !== null && row.episodeSeasonNumber > 0) {
            const key = `${row.mediaItemId}:${row.episodeSeasonNumber}`;
            const epSet = watchedEpisodesByShowSeason.get(key) ?? new Set<string>();
            epSet.add(row.tvEpisodeId);
            watchedEpisodesByShowSeason.set(key, epSet);
          }
        } else {
          movieWatches += 1;
          movieMinutes += minutes;
          uniqueMovies.add(row.mediaItemId);
          if (monthBucket) monthBucket.moviesWatched += 1;
        }
        if (monthKey && monthBucket) {
          monthlyMap.set(monthKey, monthBucket);
        }

        const mStat = mediaWatchStats.get(row.mediaItemId) ?? { watches: 0, minutes: 0 };
        mStat.watches += 1;
        mStat.minutes += minutes;
        mediaWatchStats.set(row.mediaItemId, mStat);
      }

      // Compute completed regular seasons (seasonNumber > 0, watched >= active episodeCount)
      let completedSeasons = 0;
      const watchedShowIds = Array.from(uniqueShows);
      if (watchedShowIds.length > 0) {
        const [seasons, ignoreRows] = await Promise.all([
          tx
            .select({
              mediaItemId: tvSeasons.mediaItemId,
              seasonNumber: tvSeasons.seasonNumber,
              episodeCount: tvSeasons.episodeCount,
            })
            .from(tvSeasons)
            .where(
              and(inArray(tvSeasons.mediaItemId, watchedShowIds), gte(tvSeasons.seasonNumber, 1)),
            ),
          tx
            .select({
              mediaItemId: userTvIgnores.mediaItemId,
              seasonNumber: userTvIgnores.seasonNumber,
              tvEpisodeId: userTvIgnores.tvEpisodeId,
            })
            .from(userTvIgnores)
            .where(
              and(
                eq(userTvIgnores.userId, auth.user.id),
                inArray(userTvIgnores.mediaItemId, watchedShowIds),
              ),
            ),
        ]);

        const ignoredSeasonKeys = new Set<string>();
        const ignoredEpisodesBySeason = new Map<string, Set<string>>();
        for (const ig of ignoreRows) {
          const key = `${ig.mediaItemId}:${ig.seasonNumber}`;
          if (ig.tvEpisodeId === null) {
            ignoredSeasonKeys.add(key);
          } else {
            const set = ignoredEpisodesBySeason.get(key) ?? new Set<string>();
            set.add(ig.tvEpisodeId);
            ignoredEpisodesBySeason.set(key, set);
          }
        }

        for (const s of seasons) {
          const key = `${s.mediaItemId}:${s.seasonNumber}`;
          if (ignoredSeasonKeys.has(key)) continue;
          const watchedSet = watchedEpisodesByShowSeason.get(key);
          const watchedCount = watchedSet?.size ?? 0;
          let ignoredUnwatched = 0;
          for (const epId of ignoredEpisodesBySeason.get(key) ?? []) {
            if (!watchedSet?.has(epId)) {
              ignoredUnwatched += 1;
            }
          }
          const effectiveTotal = Math.max(0, s.episodeCount - ignoredUnwatched);
          if (effectiveTotal > 0 && watchedCount >= effectiveTotal) {
            completedSeasons += 1;
          }
        }
      }

      // Genre aggregation
      const mediaIds = Array.from(mediaWatchStats.keys());
      const genreBuckets = new Map<
        string,
        { slug: string; name: string; watchCount: number; minutesWatched: number }
      >();
      if (mediaIds.length > 0) {
        const genreLinks = await tx
          .select({
            mediaItemId: mediaItemGenres.mediaItemId,
            slug: mediaGenres.slug,
            name: mediaGenres.name,
          })
          .from(mediaItemGenres)
          .innerJoin(mediaGenres, eq(mediaItemGenres.genreId, mediaGenres.id))
          .where(inArray(mediaItemGenres.mediaItemId, mediaIds));

        for (const link of genreLinks) {
          const mStat = mediaWatchStats.get(link.mediaItemId);
          if (!mStat) continue;
          const bucket = genreBuckets.get(link.slug) ?? {
            slug: link.slug,
            name: link.name,
            watchCount: 0,
            minutesWatched: 0,
          };
          bucket.watchCount += mStat.watches;
          bucket.minutesWatched += mStat.minutes;
          genreBuckets.set(link.slug, bucket);
        }
      }

      const topGenres = Array.from(genreBuckets.values())
        .sort((a, b) => b.watchCount - a.watchCount || b.minutesWatched - a.minutesWatched)
        .slice(0, 8);

      const monthlyTimeline = Array.from(monthlyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-12)
        .map(([month, data]) => ({ month, ...data }));

      const ratedValues = libraryRows
        .map((r) => (r.rating !== null ? Number(r.rating) : null))
        .filter((v): v is number => v !== null && Number.isFinite(v));
      const averageRating =
        ratedValues.length > 0
          ? Math.round((ratedValues.reduce((a, b) => a + b, 0) / ratedValues.length) * 10) / 10
          : null;

      const topRatedTitles = libraryRows
        .filter((r) => r.rating !== null && Number.isFinite(Number(r.rating)))
        .map((r) => ({
          mediaItemId: r.mediaItemId,
          title: r.title,
          mediaType: r.mediaType,
          posterUrl: r.posterUrl,
          rating: Number(r.rating),
        }))
        .sort((a, b) => b.rating - a.rating || a.title.localeCompare(b.title))
        .slice(0, 8);

      const contributingRecords = [...scopedActivities]
        .sort((a, b) => (b.watchedAt?.getTime() ?? 0) - (a.watchedAt?.getTime() ?? 0))
        .slice(0, 100)
        .map((row) => {
          const { minutes, missing } = resolveActivityMinutes(row);
          return {
            id: row.activityId,
            mediaItemId: row.mediaItemId,
            title: row.title,
            mediaType: row.mediaType,
            watchedAt: row.watchedAt ? row.watchedAt.toISOString() : null,
            isRewatch: row.isRewatch,
            minutes,
            missingRuntime: missing,
            seasonNumber: row.episodeSeasonNumber,
            episodeNumber: row.episodeNumber,
          };
        });

      const dailyMap = new Map<string, { watches: number; minutes: number }>();
      for (const row of scopedActivities) {
        if (!row.watchedAt) continue;
        const dateKey = formatDateKeyInTimeZone(row.watchedAt, timeZone);
        const { minutes } = resolveActivityMinutes(row);
        const existing = dailyMap.get(dateKey) ?? { watches: 0, minutes: 0 };
        existing.watches += 1;
        existing.minutes += minutes;
        dailyMap.set(dateKey, existing);
      }

      const dailyActivity = Array.from(dailyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, data]) => ({ date, ...data }));

      const streakSource = window.from || window.to ? scopedActivities : allActivities;

      return {
        year: year ?? null,
        period: {
          range: window.range,
          from: window.from ? window.from.toISOString().slice(0, 10) : null,
          to: window.to ? window.to.toISOString().slice(0, 10) : null,
        },
        comparison,
        unknownDate: unknownDateBucket,
        watchTime: {
          totalMinutes: movieMinutes + tvMinutes,
          movieMinutes,
          tvMinutes,
          missingRuntimeEvents,
          unknownDateMinutes,
        },
        counts: {
          totalWatches: scopedActivities.length,
          movieWatches,
          episodeWatches,
          rewatches,
          unknownDateWatches,
          uniqueMoviesWatched: uniqueMovies.size,
          uniqueShowsWatched: uniqueShows.size,
          completedSeasons,
          libraryMovies: libraryRows.filter((r) => r.mediaType === "movie").length,
          libraryTvShows: libraryRows.filter((r) => r.mediaType === "tv_show").length,
          watchlistCount: libraryRows.filter((r) => r.inWatchlist).length,
          averageRating,
        },
        streaks: computeStreaks(
          streakSource.map((r) => r.watchedAt).filter((d): d is Date => d !== null),
          timeZone,
        ),
        topGenres,
        monthlyTimeline,
        dailyActivity,
        timeOfDay: computeTimeOfDayDistribution(scopedAnalyticsEvents, timeZone),
        rankings: {
          mostWatchedTitles: computeMostWatchedRankings(scopedAnalyticsEvents, 8),
          topRatedTitles,
        },
        contributingRecords,
        goals: goalRows.map((goal) => evaluateGoalProgress(goal, allActivities)),
      };
    });

    return c.json(overview, 200);
  });

  const listGoalsRoute = createRoute({
    method: "get",
    path: "/api/v1/statistics/goals",
    tags: ["Statistics"],
    summary: "List authenticated user's personal watching goals with live progress",
    responses: {
      200: {
        description: "Personal goals",
        content: { "application/json": { schema: goalListResponseSchema } },
      },
    },
  });

  app.openapi(listGoalsRoute, async (c) => {
    const auth = getAuthContext(c);
    const items = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [goals, activities] = await Promise.all([
        tx
          .select()
          .from(userGoals)
          .where(eq(userGoals.userId, auth.user.id))
          .orderBy(desc(userGoals.periodYear), desc(userGoals.createdAt)),
        fetchUserActivityStatRows(tx, auth.user.id),
      ]);
      return goals.map((goal) => evaluateGoalProgress(goal, activities));
    });
    return c.json({ items }, 200);
  });

  const createGoalRoute = createRoute({
    method: "post",
    path: "/api/v1/statistics/goals",
    tags: ["Statistics"],
    summary: "Create a personal monthly or yearly watching goal",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: createGoalSchema } },
      },
    },
    responses: {
      201: {
        description: "Goal created",
        content: { "application/json": { schema: goalProgressSchema } },
      },
      400: {
        description: "Validation failed",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(createGoalRoute, async (c) => {
    const auth = getAuthContext(c);
    const body = c.req.valid("json");

    if (body.period === "monthly" && !body.periodMonth) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "periodMonth (1-12) is required for monthly goals",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const created = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [row] = await tx
        .insert(userGoals)
        .values({
          userId: auth.user.id,
          title: body.title,
          metric: body.metric,
          period: body.period,
          targetValue: body.targetValue,
          periodYear: body.periodYear,
          periodMonth: body.period === "monthly" ? (body.periodMonth ?? null) : null,
        })
        .returning();
      if (!row) return null;
      const activities = await fetchUserActivityStatRows(tx, auth.user.id);
      return evaluateGoalProgress(row, activities);
    });

    if (!created) {
      return c.json(
        {
          error: {
            code: "INTERNAL_ERROR" as const,
            message: "Failed to create goal",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    return c.json(created, 201);
  });

  const updateGoalRoute = createRoute({
    method: "patch",
    path: "/api/v1/statistics/goals/{goalId}",
    tags: ["Statistics"],
    summary: "Update a personal watching goal",
    request: {
      params: z.object({ goalId: z.string().uuid() }),
      body: {
        required: true,
        content: { "application/json": { schema: updateGoalSchema } },
      },
    },
    responses: {
      200: {
        description: "Goal updated",
        content: { "application/json": { schema: goalProgressSchema } },
      },
      404: {
        description: "Goal not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(updateGoalRoute, async (c) => {
    const auth = getAuthContext(c);
    const { goalId } = c.req.valid("param");
    const body = c.req.valid("json");

    const updated = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [existing] = await tx
        .select()
        .from(userGoals)
        .where(and(eq(userGoals.id, goalId), eq(userGoals.userId, auth.user.id)))
        .limit(1);
      if (!existing) return null;

      const [row] = await tx
        .update(userGoals)
        .set({
          title: body.title ?? existing.title,
          targetValue: body.targetValue ?? existing.targetValue,
          updatedAt: new Date(),
        })
        .where(and(eq(userGoals.id, goalId), eq(userGoals.userId, auth.user.id)))
        .returning();
      if (!row) return null;
      const activities = await fetchUserActivityStatRows(tx, auth.user.id);
      return evaluateGoalProgress(row, activities);
    });

    if (!updated) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Goal not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(updated, 200);
  });

  const deleteGoalRoute = createRoute({
    method: "delete",
    path: "/api/v1/statistics/goals/{goalId}",
    tags: ["Statistics"],
    summary: "Delete a personal watching goal",
    request: {
      params: z.object({ goalId: z.string().uuid() }),
    },
    responses: {
      204: { description: "Goal deleted" },
      404: {
        description: "Goal not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(deleteGoalRoute, async (c) => {
    const auth = getAuthContext(c);
    const { goalId } = c.req.valid("param");

    const deleted = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const rows = await tx
        .delete(userGoals)
        .where(and(eq(userGoals.id, goalId), eq(userGoals.userId, auth.user.id)))
        .returning({ id: userGoals.id });
      return rows.length > 0;
    });

    if (!deleted) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Goal not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.body(null, 204);
  });
}
