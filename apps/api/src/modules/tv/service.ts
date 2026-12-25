import {
  mediaActivity,
  mediaExternalIds,
  mediaItems,
  type OryvenDatabase,
  tvEpisodes,
  tvSeasons,
  tvShowDetails,
  userMedia,
  userPlaybackProgress,
  userTvIgnores,
  withUserContext,
} from "@oryven/database";
import {
  isDateInFuture,
  type MarkSeasonWatchedInput,
  type MovieGenre,
  type MoviePersonCredit,
  TMDB_ATTRIBUTION_TEXT,
  type TvEpisodeIgnoreResponse,
  type TvProgressSummary,
  type TvSeasonDetailResponse,
  type TvShowCreator,
  type TvShowDetailResponse,
} from "@oryven/shared";
import { and, asc, eq, gte, inArray, isNotNull, isNull, max, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { toCatalogItemDto } from "../catalog/routes.ts";
import {
  type CatalogTransaction,
  loadCatalogRelations,
  mapUserMediaRowToEntry,
  upsertCatalogCredits,
  upsertCatalogGenres,
} from "../movies/catalog-upsert.ts";
import {
  loadEpisodeLocalizationMap,
  loadMediaLocalizationMap,
  normalizeLocaleCode,
  upsertEpisodeLocalizations,
  upsertMediaLocalization,
} from "../movies/localization.ts";
import type { TmdbAdapterClient, TmdbTvSeasonData, TmdbTvShowData } from "../movies/tmdb.ts";

export interface RegularEpisodeCandidate {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  name: string;
  airDate: string | null;
  stillUrl: string | null;
}

/**
 * Selects `nextEpisode` and `upcomingEpisode` from regular (season >= 1) episodes
 * ordered by `(seasonNumber ASC, episodeNumber ASC)` relative to the user's current
 * progression anchor (the furthest watched regular episode).
 *
 * - If no regular episodes are watched, starts from the first regular episode (e.g. S1E1).
 * - If the user started from a later season (e.g. S10E1) or skipped earlier episodes,
 *   the anchor is the furthest watched regular episode so earlier gaps are ignored.
 * - If the next episode after the anchor is in the future, `nextEpisode` is null and
 *   `upcomingEpisode` is that future episode.
 */
export function selectNextAndUpcomingEpisodes<T extends RegularEpisodeCandidate>(
  regularEpisodes: readonly T[],
  watchedSet: ReadonlySet<string>,
  todayIso: string,
  ignoredEpisodeIds: ReadonlySet<string> = new Set(),
  ignoredSeasons: ReadonlySet<number> = new Set(),
): { nextEpisode: T | null; upcomingEpisode: T | null } {
  let anchorIndex = -1;
  for (let i = regularEpisodes.length - 1; i >= 0; i -= 1) {
    const ep = regularEpisodes[i];
    if (ep && watchedSet.has(ep.id)) {
      anchorIndex = i;
      break;
    }
  }

  const candidate =
    regularEpisodes
      .slice(anchorIndex + 1)
      .find(
        (ep) =>
          !watchedSet.has(ep.id) &&
          !ignoredEpisodeIds.has(ep.id) &&
          !ignoredSeasons.has(ep.seasonNumber),
      ) ?? null;
  if (!candidate) {
    return { nextEpisode: null, upcomingEpisode: null };
  }
  if (isDateInFuture(candidate.airDate, todayIso)) {
    return { nextEpisode: null, upcomingEpisode: candidate };
  }
  return { nextEpisode: candidate, upcomingEpisode: null };
}

/**
 * Recomputes user TV progress (excluding Season 0 Specials and ignored seasons/episodes
 * from denominator, percentage, and nextUp).
 */
export async function computeUserTvProgress(
  tx: CatalogTransaction,
  userId: string,
  mediaItemId: string,
): Promise<{
  progress: TvProgressSummary;
  watchedBySeason: Map<number, number>;
  ignoredSeasons: Set<number>;
  ignoredBySeason: Map<number, number>;
  inProduction: boolean;
}> {
  const [showRows, seasonRows, regularEpisodes, watchedEpisodeRows, ignoreRows] = await Promise.all(
    [
      tx
        .select({ inProduction: tvShowDetails.inProduction })
        .from(tvShowDetails)
        .where(eq(tvShowDetails.mediaItemId, mediaItemId))
        .limit(1),
      tx
        .select({
          seasonNumber: tvSeasons.seasonNumber,
          episodeCount: tvSeasons.episodeCount,
        })
        .from(tvSeasons)
        .where(eq(tvSeasons.mediaItemId, mediaItemId)),
      tx
        .select({
          id: tvEpisodes.id,
          seasonNumber: tvEpisodes.seasonNumber,
          episodeNumber: tvEpisodes.episodeNumber,
          name: tvEpisodes.name,
          airDate: tvEpisodes.airDate,
          stillUrl: tvEpisodes.stillUrl,
        })
        .from(tvEpisodes)
        .where(and(eq(tvEpisodes.mediaItemId, mediaItemId), gte(tvEpisodes.seasonNumber, 1)))
        .orderBy(asc(tvEpisodes.seasonNumber), asc(tvEpisodes.episodeNumber)),
      tx
        .select({
          tvEpisodeId: mediaActivity.tvEpisodeId,
          seasonNumber: tvEpisodes.seasonNumber,
          watchCount: sql<number>`count(*)::int`,
        })
        .from(mediaActivity)
        .innerJoin(tvEpisodes, eq(mediaActivity.tvEpisodeId, tvEpisodes.id))
        .where(
          and(
            eq(mediaActivity.userId, userId),
            eq(mediaActivity.mediaItemId, mediaItemId),
            isNotNull(mediaActivity.tvEpisodeId),
          ),
        )
        .groupBy(mediaActivity.tvEpisodeId, tvEpisodes.seasonNumber),
      tx
        .select({
          seasonNumber: userTvIgnores.seasonNumber,
          tvEpisodeId: userTvIgnores.tvEpisodeId,
        })
        .from(userTvIgnores)
        .where(and(eq(userTvIgnores.userId, userId), eq(userTvIgnores.mediaItemId, mediaItemId))),
    ],
  );

  const watchedSet = new Set<string>();
  const watchedBySeason = new Map<number, number>();
  let watchedRegularEpisodes = 0;
  let totalWatchCount = 0;

  for (const row of watchedEpisodeRows) {
    if (!row.tvEpisodeId) continue;
    watchedSet.add(row.tvEpisodeId);
    totalWatchCount += Number(row.watchCount ?? 1);
    watchedBySeason.set(row.seasonNumber, (watchedBySeason.get(row.seasonNumber) ?? 0) + 1);
    if (row.seasonNumber >= 1) {
      watchedRegularEpisodes += 1;
    }
  }

  const ignoredSeasons = new Set<number>();
  const ignoredEpisodeIds = new Set<string>();
  const ignoredBySeason = new Map<number, number>();
  const ignoredUnwatchedBySeason = new Map<number, number>();

  for (const row of ignoreRows) {
    if (row.tvEpisodeId === null) {
      ignoredSeasons.add(row.seasonNumber);
    } else {
      ignoredEpisodeIds.add(row.tvEpisodeId);
      ignoredBySeason.set(row.seasonNumber, (ignoredBySeason.get(row.seasonNumber) ?? 0) + 1);
      if (!watchedSet.has(row.tvEpisodeId)) {
        ignoredUnwatchedBySeason.set(
          row.seasonNumber,
          (ignoredUnwatchedBySeason.get(row.seasonNumber) ?? 0) + 1,
        );
      }
    }
  }

  let totalRegularFromSeasons = 0;
  for (const season of seasonRows) {
    if (season.seasonNumber >= 1) {
      const watchedInSeason = watchedBySeason.get(season.seasonNumber) ?? 0;
      if (ignoredSeasons.has(season.seasonNumber)) {
        totalRegularFromSeasons += watchedInSeason;
      } else {
        const ignoredUnwatched = ignoredUnwatchedBySeason.get(season.seasonNumber) ?? 0;
        totalRegularFromSeasons += Math.max(
          watchedInSeason,
          season.episodeCount - ignoredUnwatched,
        );
      }
    }
  }

  const activeRegularEpisodesCount = regularEpisodes.filter(
    (ep) =>
      watchedSet.has(ep.id) ||
      (!ignoredSeasons.has(ep.seasonNumber) && !ignoredEpisodeIds.has(ep.id)),
  ).length;

  const totalRegularEpisodes = Math.max(
    totalRegularFromSeasons,
    activeRegularEpisodesCount,
    watchedRegularEpisodes,
  );
  const completionPercentage =
    totalRegularEpisodes > 0
      ? Math.min(100, Math.round((watchedRegularEpisodes / totalRegularEpisodes) * 100))
      : 0;

  const todayIso = new Date().toISOString().slice(0, 10);
  const { nextEpisode: nextEpRow, upcomingEpisode: upcomingEpRow } = selectNextAndUpcomingEpisodes(
    regularEpisodes,
    watchedSet,
    todayIso,
    ignoredEpisodeIds,
    ignoredSeasons,
  );

  return {
    progress: {
      watchedRegularEpisodes,
      totalRegularEpisodes,
      completionPercentage,
      totalWatchCount,
      nextEpisode: nextEpRow
        ? {
            id: nextEpRow.id,
            seasonNumber: nextEpRow.seasonNumber,
            episodeNumber: nextEpRow.episodeNumber,
            name: nextEpRow.name,
            airDate: nextEpRow.airDate,
            stillUrl: nextEpRow.stillUrl,
          }
        : null,
      upcomingEpisode: upcomingEpRow
        ? {
            id: upcomingEpRow.id,
            seasonNumber: upcomingEpRow.seasonNumber,
            episodeNumber: upcomingEpRow.episodeNumber,
            name: upcomingEpRow.name,
            airDate: upcomingEpRow.airDate,
            stillUrl: upcomingEpRow.stillUrl,
          }
        : null,
    },
    watchedBySeason,
    ignoredSeasons,
    ignoredBySeason,
    inProduction: showRows[0]?.inProduction ?? false,
  };
}

/**
 * Batch version of `computeUserTvProgress` using 4 constant `inArray` queries
 * instead of 4 queries per TV show (#220).
 */
export async function computeUserTvProgressBatch(
  tx: CatalogTransaction,
  userId: string,
  mediaItemIds: readonly string[],
): Promise<
  Map<
    string,
    {
      progress: TvProgressSummary;
      watchedBySeason: Map<number, number>;
      inProduction: boolean;
    }
  >
> {
  const uniqueIds = Array.from(new Set(mediaItemIds));
  const result = new Map<
    string,
    {
      progress: TvProgressSummary;
      watchedBySeason: Map<number, number>;
      inProduction: boolean;
    }
  >();
  if (uniqueIds.length === 0) return result;

  const [showRows, seasonRows, regularEpisodes, watchedEpisodeRows, ignoreRows] = await Promise.all(
    [
      tx
        .select({
          mediaItemId: tvShowDetails.mediaItemId,
          inProduction: tvShowDetails.inProduction,
        })
        .from(tvShowDetails)
        .where(inArray(tvShowDetails.mediaItemId, uniqueIds)),
      tx
        .select({
          mediaItemId: tvSeasons.mediaItemId,
          seasonNumber: tvSeasons.seasonNumber,
          episodeCount: tvSeasons.episodeCount,
        })
        .from(tvSeasons)
        .where(inArray(tvSeasons.mediaItemId, uniqueIds)),
      tx
        .select({
          id: tvEpisodes.id,
          mediaItemId: tvEpisodes.mediaItemId,
          seasonNumber: tvEpisodes.seasonNumber,
          episodeNumber: tvEpisodes.episodeNumber,
          name: tvEpisodes.name,
          airDate: tvEpisodes.airDate,
          stillUrl: tvEpisodes.stillUrl,
        })
        .from(tvEpisodes)
        .where(and(inArray(tvEpisodes.mediaItemId, uniqueIds), gte(tvEpisodes.seasonNumber, 1)))
        .orderBy(asc(tvEpisodes.seasonNumber), asc(tvEpisodes.episodeNumber)),
      tx
        .select({
          mediaItemId: mediaActivity.mediaItemId,
          tvEpisodeId: mediaActivity.tvEpisodeId,
          seasonNumber: tvEpisodes.seasonNumber,
          watchCount: sql<number>`count(*)::int`,
        })
        .from(mediaActivity)
        .innerJoin(tvEpisodes, eq(mediaActivity.tvEpisodeId, tvEpisodes.id))
        .where(
          and(
            eq(mediaActivity.userId, userId),
            inArray(mediaActivity.mediaItemId, uniqueIds),
            isNotNull(mediaActivity.tvEpisodeId),
          ),
        )
        .groupBy(mediaActivity.mediaItemId, mediaActivity.tvEpisodeId, tvEpisodes.seasonNumber),
      tx
        .select({
          mediaItemId: userTvIgnores.mediaItemId,
          seasonNumber: userTvIgnores.seasonNumber,
          tvEpisodeId: userTvIgnores.tvEpisodeId,
        })
        .from(userTvIgnores)
        .where(
          and(eq(userTvIgnores.userId, userId), inArray(userTvIgnores.mediaItemId, uniqueIds)),
        ),
    ],
  );

  const inProductionByShow = new Map<string, boolean>();
  for (const row of showRows) {
    inProductionByShow.set(row.mediaItemId, row.inProduction);
  }

  const seasonsByShow = new Map<string, Array<{ seasonNumber: number; episodeCount: number }>>();
  for (const season of seasonRows) {
    if (season.seasonNumber >= 1) {
      const list = seasonsByShow.get(season.mediaItemId);
      if (list) list.push(season);
      else seasonsByShow.set(season.mediaItemId, [season]);
    }
  }

  const episodesByShow = new Map<string, RegularEpisodeCandidate[]>();
  for (const ep of regularEpisodes) {
    const list = episodesByShow.get(ep.mediaItemId);
    if (list) list.push(ep);
    else episodesByShow.set(ep.mediaItemId, [ep]);
  }

  const watchedByShow = new Map<
    string,
    {
      watchedSet: Set<string>;
      watchedBySeason: Map<number, number>;
      watchedRegularEpisodes: number;
      totalWatchCount: number;
    }
  >();

  for (const row of watchedEpisodeRows) {
    if (!row.tvEpisodeId) continue;
    let acc = watchedByShow.get(row.mediaItemId);
    if (!acc) {
      acc = {
        watchedSet: new Set<string>(),
        watchedBySeason: new Map<number, number>(),
        watchedRegularEpisodes: 0,
        totalWatchCount: 0,
      };
      watchedByShow.set(row.mediaItemId, acc);
    }
    acc.watchedSet.add(row.tvEpisodeId);
    acc.totalWatchCount += Number(row.watchCount ?? 1);
    acc.watchedBySeason.set(row.seasonNumber, (acc.watchedBySeason.get(row.seasonNumber) ?? 0) + 1);
    if (row.seasonNumber >= 1) {
      acc.watchedRegularEpisodes += 1;
    }
  }

  const ignoresByShow = new Map<
    string,
    {
      ignoredSeasons: Set<number>;
      ignoredEpisodeIds: Set<string>;
      ignoredUnwatchedBySeason: Map<number, number>;
    }
  >();

  for (const row of ignoreRows) {
    let ig = ignoresByShow.get(row.mediaItemId);
    if (!ig) {
      ig = {
        ignoredSeasons: new Set<number>(),
        ignoredEpisodeIds: new Set<string>(),
        ignoredUnwatchedBySeason: new Map<number, number>(),
      };
      ignoresByShow.set(row.mediaItemId, ig);
    }
    if (row.tvEpisodeId === null) {
      ig.ignoredSeasons.add(row.seasonNumber);
    } else {
      ig.ignoredEpisodeIds.add(row.tvEpisodeId);
      const watchedSet = watchedByShow.get(row.mediaItemId)?.watchedSet;
      if (!watchedSet?.has(row.tvEpisodeId)) {
        ig.ignoredUnwatchedBySeason.set(
          row.seasonNumber,
          (ig.ignoredUnwatchedBySeason.get(row.seasonNumber) ?? 0) + 1,
        );
      }
    }
  }

  const todayIso = new Date().toISOString().slice(0, 10);

  for (const mediaItemId of uniqueIds) {
    const eps = episodesByShow.get(mediaItemId) ?? [];
    const acc = watchedByShow.get(mediaItemId);
    const watchedSet = acc?.watchedSet ?? new Set<string>();
    const watchedBySeason = acc?.watchedBySeason ?? new Map<number, number>();
    const watchedRegularEpisodes = acc?.watchedRegularEpisodes ?? 0;
    const totalWatchCount = acc?.totalWatchCount ?? 0;

    const ig = ignoresByShow.get(mediaItemId);
    const ignoredSeasons = ig?.ignoredSeasons ?? new Set<number>();
    const ignoredEpisodeIds = ig?.ignoredEpisodeIds ?? new Set<string>();
    const ignoredUnwatchedBySeason = ig?.ignoredUnwatchedBySeason ?? new Map<number, number>();

    let totalRegularFromSeasons = 0;
    for (const season of seasonsByShow.get(mediaItemId) ?? []) {
      const watchedInSeason = watchedBySeason.get(season.seasonNumber) ?? 0;
      if (ignoredSeasons.has(season.seasonNumber)) {
        totalRegularFromSeasons += watchedInSeason;
      } else {
        const ignoredUnwatched = ignoredUnwatchedBySeason.get(season.seasonNumber) ?? 0;
        totalRegularFromSeasons += Math.max(
          watchedInSeason,
          season.episodeCount - ignoredUnwatched,
        );
      }
    }

    const activeRegularEpisodesCount = eps.filter(
      (ep) =>
        watchedSet.has(ep.id) ||
        (!ignoredSeasons.has(ep.seasonNumber) && !ignoredEpisodeIds.has(ep.id)),
    ).length;

    const totalRegularEpisodes = Math.max(
      totalRegularFromSeasons,
      activeRegularEpisodesCount,
      watchedRegularEpisodes,
    );
    const completionPercentage =
      totalRegularEpisodes > 0
        ? Math.min(100, Math.round((watchedRegularEpisodes / totalRegularEpisodes) * 100))
        : 0;

    const { nextEpisode: nextEpRow, upcomingEpisode: upcomingEpRow } =
      selectNextAndUpcomingEpisodes(eps, watchedSet, todayIso, ignoredEpisodeIds, ignoredSeasons);

    result.set(mediaItemId, {
      progress: {
        watchedRegularEpisodes,
        totalRegularEpisodes,
        completionPercentage,
        totalWatchCount,
        nextEpisode: nextEpRow
          ? {
              id: nextEpRow.id,
              seasonNumber: nextEpRow.seasonNumber,
              episodeNumber: nextEpRow.episodeNumber,
              name: nextEpRow.name,
              airDate: nextEpRow.airDate,
              stillUrl: nextEpRow.stillUrl,
            }
          : null,
        upcomingEpisode: upcomingEpRow
          ? {
              id: upcomingEpRow.id,
              seasonNumber: upcomingEpRow.seasonNumber,
              episodeNumber: upcomingEpRow.episodeNumber,
              name: upcomingEpRow.name,
              airDate: upcomingEpRow.airDate,
              stillUrl: upcomingEpRow.stillUrl,
            }
          : null,
      },
      watchedBySeason,
      inProduction: inProductionByShow.get(mediaItemId) ?? false,
    });
  }

  return result;
}

export interface SyncTvLibraryStatusOptions {
  createIfMissing?: boolean;
  preserveDropped?: boolean;
  downgradeIfEmpty?: boolean;
}

/**
 * Updates `user_media` status for a TV show after watching an episode or season,
 * honoring Season 0 exclusion from completion.
 */
export async function syncTvLibraryStatusAfterWatch(
  tx: CatalogTransaction,
  userId: string,
  mediaItemId: string,
  options?: SyncTvLibraryStatusOptions,
): Promise<void> {
  const { progress, inProduction } = await computeUserTvProgress(tx, userId, mediaItemId);

  const nextStatus =
    progress.watchedRegularEpisodes > 0 &&
    progress.totalRegularEpisodes > 0 &&
    progress.watchedRegularEpisodes >= progress.totalRegularEpisodes &&
    !inProduction
      ? ("completed" as const)
      : progress.watchedRegularEpisodes > 0
        ? ("in_progress" as const)
        : ("planned" as const);

  const existing = await tx
    .select({ id: userMedia.id, status: userMedia.status })
    .from(userMedia)
    .where(and(eq(userMedia.userId, userId), eq(userMedia.mediaItemId, mediaItemId)))
    .limit(1);

  if (existing[0]) {
    if (options?.preserveDropped && existing[0].status === "dropped") {
      return;
    }
    if (progress.watchedRegularEpisodes > 0) {
      await tx
        .update(userMedia)
        .set({
          status: nextStatus,
          inWatchlist: nextStatus === "completed" ? false : undefined,
          updatedAt: new Date(),
        })
        .where(and(eq(userMedia.id, existing[0].id), eq(userMedia.userId, userId)));
    } else if (
      options?.downgradeIfEmpty &&
      existing[0].status !== "planned" &&
      existing[0].status !== "dropped" &&
      existing[0].status !== "paused"
    ) {
      await tx
        .update(userMedia)
        .set({
          status: "planned",
          updatedAt: new Date(),
        })
        .where(and(eq(userMedia.id, existing[0].id), eq(userMedia.userId, userId)));
    }
  } else if (options?.createIfMissing !== false) {
    await tx
      .insert(userMedia)
      .values({
        userId,
        mediaItemId,
        status: nextStatus,
        inWatchlist: false,
      })
      .onConflictDoNothing({
        target: [userMedia.userId, userMedia.mediaItemId],
      });
  }
}

export class TvService {
  constructor(
    private readonly db: OryvenDatabase,
    private readonly tmdb: TmdbAdapterClient,
  ) {}

  async importTmdbTvShow(
    tmdbId: string,
    userId: string,
    locale?: string,
  ): Promise<TvShowDetailResponse> {
    if (!this.tmdb.getTvShowDetails) {
      throw new HTTPException(503, {
        message: "TV show import is not supported by the active metadata adapter",
      });
    }
    const data = await this.tmdb.getTvShowDetails(tmdbId, "en");
    if (!data) {
      throw new HTTPException(404, { message: `TV show with TMDB ID ${tmdbId} was not found` });
    }

    const mediaItemId = await this.upsertTmdbTvShow(data);
    const normalizedLocale = normalizeLocaleCode(locale);
    if (normalizedLocale !== "en") {
      const localized = await this.tmdb
        .getTvShowDetails(tmdbId, normalizedLocale)
        .catch(() => null);
      if (localized) {
        await upsertMediaLocalization(this.db, mediaItemId, normalizedLocale, {
          title: localized.title,
          overview: localized.overview,
          tagline: localized.tagline,
          posterUrl: localized.posterUrl,
          backdropUrl: localized.backdropUrl,
        });
      }
    }
    const detail = await this.getLocalTvShowDetails(mediaItemId, userId, normalizedLocale);
    if (!detail) {
      throw new Error("Imported TV show could not be loaded");
    }
    return detail;
  }

  private async upsertTmdbTvShow(data: TmdbTvShowData): Promise<string> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`tmdb:tv:${data.tmdbId}`}))`);

      const existing = await tx
        .select({ mediaItemId: mediaExternalIds.mediaItemId })
        .from(mediaExternalIds)
        .where(
          and(
            eq(mediaExternalIds.provider, "tmdb"),
            eq(mediaExternalIds.namespace, "tv"),
            eq(mediaExternalIds.externalId, data.tmdbId),
          ),
        )
        .limit(1);

      let mediaItemId = existing[0]?.mediaItemId;

      if (!mediaItemId) {
        const inserted = await tx
          .insert(mediaItems)
          .values({
            mediaType: "tv_show",
            title: data.title,
            originalTitle: data.originalTitle,
            overview: data.overview,
            releaseDate: data.firstAirDate,
            posterUrl: data.posterUrl,
            backdropUrl: data.backdropUrl,
          })
          .returning({ id: mediaItems.id });

        mediaItemId = inserted[0]?.id;
        if (!mediaItemId) {
          throw new Error("Failed to insert TV show catalog record");
        }

        await tx
          .insert(mediaExternalIds)
          .values({
            mediaItemId,
            provider: "tmdb",
            namespace: "tv",
            externalId: data.tmdbId,
          })
          .onConflictDoNothing();
      } else {
        await tx
          .update(mediaItems)
          .set({
            title: data.title,
            originalTitle: data.originalTitle,
            overview: data.overview,
            releaseDate: data.firstAirDate,
            posterUrl: data.posterUrl,
            backdropUrl: data.backdropUrl,
            updatedAt: new Date(),
          })
          .where(eq(mediaItems.id, mediaItemId));
      }

      await tx
        .insert(tvShowDetails)
        .values({
          mediaItemId,
          firstAirDate: data.firstAirDate,
          lastAirDate: data.lastAirDate,
          numberOfSeasons: data.numberOfSeasons,
          numberOfEpisodes: data.numberOfEpisodes,
          episodeRunTimeMinutes: data.episodeRunTimeMinutes,
          status: data.status,
          tagline: data.tagline,
          inProduction: data.inProduction,
        })
        .onConflictDoUpdate({
          target: tvShowDetails.mediaItemId,
          set: {
            firstAirDate: data.firstAirDate,
            lastAirDate: data.lastAirDate,
            numberOfSeasons: data.numberOfSeasons,
            numberOfEpisodes: data.numberOfEpisodes,
            episodeRunTimeMinutes: data.episodeRunTimeMinutes,
            status: data.status,
            tagline: data.tagline,
            inProduction: data.inProduction,
            updatedAt: new Date(),
          },
        });

      await upsertCatalogGenres(tx, mediaItemId, data.genres);
      await upsertCatalogCredits(tx, mediaItemId, [
        ...data.creators.map((creator, idx) => ({
          externalId: creator.externalId,
          name: creator.name,
          role: "creator",
          characterName: null,
          profileUrl: creator.profileUrl,
          orderIndex: idx,
        })),
        ...data.cast.map((member) => ({
          externalId: member.externalId,
          name: member.name,
          role: "cast",
          characterName: member.characterName,
          profileUrl: member.profileUrl,
          orderIndex: member.orderIndex,
        })),
      ]);

      for (const season of data.seasons) {
        await tx
          .insert(tvSeasons)
          .values({
            mediaItemId,
            tmdbSeasonId: season.tmdbSeasonId,
            seasonNumber: season.seasonNumber,
            name: season.name,
            overview: season.overview,
            airDate: season.airDate,
            posterUrl: season.posterUrl,
            episodeCount: season.episodeCount,
          })
          .onConflictDoUpdate({
            target: [tvSeasons.mediaItemId, tvSeasons.seasonNumber],
            set: {
              tmdbSeasonId: season.tmdbSeasonId,
              name: season.name,
              overview: season.overview,
              airDate: season.airDate,
              posterUrl: season.posterUrl,
              episodeCount: season.episodeCount,
            },
          });
      }

      return mediaItemId;
    });
  }

  async getLocalTvShowDetails(
    mediaItemId: string,
    userId: string,
    locale?: string,
  ): Promise<TvShowDetailResponse | null> {
    const itemRows = await this.db
      .select()
      .from(mediaItems)
      .where(and(eq(mediaItems.id, mediaItemId), eq(mediaItems.mediaType, "tv_show")))
      .limit(1);

    const item = itemRows[0];
    if (!item) {
      return null;
    }

    const [{ extRows, genreRows, creditRows }, tvDetailRows, seasonRows] = await Promise.all([
      loadCatalogRelations(this.db, item.id),
      this.db.select().from(tvShowDetails).where(eq(tvShowDetails.mediaItemId, item.id)).limit(1),
      this.db
        .select()
        .from(tvSeasons)
        .where(eq(tvSeasons.mediaItemId, item.id))
        .orderBy(asc(tvSeasons.seasonNumber)),
    ]);

    const normalizedLocale = normalizeLocaleCode(locale);
    let localized = (await loadMediaLocalizationMap(this.db, [item.id], normalizedLocale)).get(
      item.id,
    );
    if (
      !localized &&
      normalizedLocale !== "en" &&
      this.tmdb.isConfigured &&
      this.tmdb.getTvShowDetails
    ) {
      const tmdbExt = extRows.find((e) => e.provider === "tmdb" && e.namespace === "tv");
      if (tmdbExt) {
        const fetched = await this.tmdb
          .getTvShowDetails(tmdbExt.externalId, normalizedLocale)
          .catch(() => null);
        if (fetched) {
          localized = {
            title: fetched.title,
            overview: fetched.overview,
            tagline: fetched.tagline,
            posterUrl: fetched.posterUrl,
            backdropUrl: fetched.backdropUrl,
          };
          await upsertMediaLocalization(this.db, item.id, normalizedLocale, localized).catch(
            () => undefined,
          );
        }
      }
    }

    const effectiveItem = localized
      ? {
          ...item,
          title: localized.title,
          overview: localized.overview ?? item.overview,
          posterUrl: localized.posterUrl ?? item.posterUrl,
          backdropUrl: localized.backdropUrl ?? item.backdropUrl,
        }
      : item;

    const userScoped = await withUserContext(this.db, userId, async (tx) => {
      const [libraryRows, progressData] = await Promise.all([
        tx
          .select()
          .from(userMedia)
          .where(and(eq(userMedia.userId, userId), eq(userMedia.mediaItemId, item.id)))
          .limit(1),
        computeUserTvProgress(tx, userId, item.id),
      ]);

      return {
        libraryRow: libraryRows[0] ?? null,
        progress: progressData.progress,
        watchedBySeason: progressData.watchedBySeason,
        ignoredSeasons: progressData.ignoredSeasons,
        ignoredBySeason: progressData.ignoredBySeason,
      };
    });

    const creators: TvShowCreator[] = creditRows
      .filter((c) => c.role === "creator")
      .map((c) => ({ name: c.name, profileUrl: c.profileUrl }));

    const cast: MoviePersonCredit[] = creditRows
      .filter((c) => c.role === "cast")
      .map((c) => ({
        id: c.id,
        name: c.name,
        role: "cast",
        characterName: c.characterName,
        profileUrl: c.profileUrl,
        orderIndex: c.orderIndex,
      }));

    const genres: MovieGenre[] = genreRows.map((g) => ({ slug: g.slug, name: g.name }));
    const details = tvDetailRows[0];

    return {
      item: toCatalogItemDto(effectiveItem, extRows, null),
      tvDetails: {
        firstAirDate: details?.firstAirDate ?? effectiveItem.releaseDate,
        lastAirDate: details?.lastAirDate ?? null,
        numberOfSeasons:
          details?.numberOfSeasons ?? seasonRows.filter((s) => s.seasonNumber >= 1).length,
        numberOfEpisodes: details?.numberOfEpisodes ?? null,
        episodeRunTimeMinutes: details?.episodeRunTimeMinutes ?? null,
        status: details?.status ?? null,
        tagline: localized?.tagline ?? details?.tagline ?? null,
        inProduction: details?.inProduction ?? false,
      },
      genres,
      creators,
      cast,
      seasons: seasonRows.map((s) => {
        const isIgnored = userScoped.ignoredSeasons.has(s.seasonNumber);
        return {
          id: s.id,
          seasonNumber: s.seasonNumber,
          name: s.name,
          overview: s.overview,
          airDate: s.airDate,
          posterUrl: s.posterUrl,
          episodeCount: s.episodeCount,
          synced: Boolean(s.syncedAt),
          watchedEpisodes: userScoped.watchedBySeason.get(s.seasonNumber) ?? 0,
          ignored: isIgnored,
          ignoredEpisodes: isIgnored
            ? s.episodeCount
            : (userScoped.ignoredBySeason.get(s.seasonNumber) ?? 0),
        };
      }),
      libraryEntry: userScoped.libraryRow ? mapUserMediaRowToEntry(userScoped.libraryRow) : null,
      progress: userScoped.progress,
      attribution: TMDB_ATTRIBUTION_TEXT,
    };
  }

  private async ensureSeasonSynced(mediaItemId: string, seasonNumber: number, locale?: string) {
    const seasonRows = await this.db
      .select()
      .from(tvSeasons)
      .where(and(eq(tvSeasons.mediaItemId, mediaItemId), eq(tvSeasons.seasonNumber, seasonNumber)))
      .limit(1);

    const season = seasonRows[0];
    if (!season) {
      return null;
    }

    const existingEpisodes = await this.db
      .select()
      .from(tvEpisodes)
      .where(eq(tvEpisodes.seasonId, season.id))
      .orderBy(asc(tvEpisodes.episodeNumber));

    const extRows = await this.db
      .select({ externalId: mediaExternalIds.externalId })
      .from(mediaExternalIds)
      .where(
        and(
          eq(mediaExternalIds.mediaItemId, mediaItemId),
          eq(mediaExternalIds.provider, "tmdb"),
          eq(mediaExternalIds.namespace, "tv"),
        ),
      )
      .limit(1);

    const tmdbId = extRows[0]?.externalId;
    const normalizedLocale = normalizeLocaleCode(locale);

    if (season.syncedAt && (existingEpisodes.length > 0 || season.episodeCount === 0)) {
      if (normalizedLocale !== "en" && existingEpisodes.length > 0) {
        const cachedLocs = await loadEpisodeLocalizationMap(
          this.db,
          existingEpisodes.map((ep) => ep.id),
          normalizedLocale,
        );
        if (cachedLocs.size === existingEpisodes.length) {
          return {
            season,
            episodes: existingEpisodes.map((ep) => {
              const loc = cachedLocs.get(ep.id);
              return loc
                ? {
                    ...ep,
                    name: loc.name || ep.name,
                    overview: loc.overview ?? ep.overview,
                  }
                : ep;
            }),
          };
        }
        if (tmdbId && this.tmdb.getTvSeasonDetails) {
          const localized = await this.tmdb
            .getTvSeasonDetails(tmdbId, seasonNumber, normalizedLocale)
            .catch(() => null);
          if (localized) {
            const epByNumber = new Map(localized.episodes.map((ep) => [ep.episodeNumber, ep]));
            const toUpsert: Array<{ tvEpisodeId: string; name: string; overview?: string | null }> =
              [];
            const localizedEpisodes = existingEpisodes.map((ep) => {
              const loc = epByNumber.get(ep.episodeNumber);
              if (loc?.name?.trim()) {
                toUpsert.push({
                  tvEpisodeId: ep.id,
                  name: loc.name.trim(),
                  overview: loc.overview ?? null,
                });
                return {
                  ...ep,
                  name: loc.name.trim(),
                  overview: loc.overview ?? ep.overview,
                };
              }
              return ep;
            });
            if (toUpsert.length > 0) {
              await upsertEpisodeLocalizations(this.db, normalizedLocale, toUpsert).catch(() => {});
            }
            return {
              season: {
                ...season,
                name: localized.name || season.name,
                overview: localized.overview ?? season.overview,
                posterUrl: localized.posterUrl ?? season.posterUrl,
              },
              episodes: localizedEpisodes,
            };
          }
        }
      }
      return { season, episodes: existingEpisodes };
    }

    if (!tmdbId || !this.tmdb.getTvSeasonDetails) {
      return { season, episodes: existingEpisodes };
    }

    const seasonData = await this.tmdb.getTvSeasonDetails(tmdbId, seasonNumber, normalizedLocale);
    if (!seasonData) {
      return { season, episodes: existingEpisodes };
    }

    return this.upsertSeasonEpisodes(mediaItemId, season.id, seasonNumber, seasonData);
  }

  private async upsertSeasonEpisodes(
    mediaItemId: string,
    seasonId: string,
    seasonNumber: number,
    seasonData: TmdbTvSeasonData,
  ) {
    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`tmdb:tv:${mediaItemId}:s:${seasonNumber}`}))`,
      );

      for (const ep of seasonData.episodes) {
        await tx
          .insert(tvEpisodes)
          .values({
            seasonId,
            mediaItemId,
            tmdbEpisodeId: ep.tmdbEpisodeId,
            seasonNumber: ep.seasonNumber,
            episodeNumber: ep.episodeNumber,
            name: ep.name,
            overview: ep.overview,
            airDate: ep.airDate,
            runtimeMinutes: ep.runtimeMinutes,
            stillUrl: ep.stillUrl,
          })
          .onConflictDoUpdate({
            target: [tvEpisodes.mediaItemId, tvEpisodes.seasonNumber, tvEpisodes.episodeNumber],
            set: {
              seasonId,
              tmdbEpisodeId: ep.tmdbEpisodeId,
              name: ep.name,
              overview: ep.overview,
              airDate: ep.airDate,
              runtimeMinutes: ep.runtimeMinutes,
              stillUrl: ep.stillUrl,
            },
          });
      }

      const [updatedSeason] = await tx
        .update(tvSeasons)
        .set({
          name: seasonData.name,
          overview: seasonData.overview,
          airDate: seasonData.airDate,
          posterUrl: seasonData.posterUrl,
          episodeCount: seasonData.episodes.length,
          syncedAt: new Date(),
        })
        .where(eq(tvSeasons.id, seasonId))
        .returning();

      const episodes = await tx
        .select()
        .from(tvEpisodes)
        .where(eq(tvEpisodes.seasonId, seasonId))
        .orderBy(asc(tvEpisodes.episodeNumber));

      if (!updatedSeason) {
        throw new Error("Season record disappeared during sync");
      }

      return { season: updatedSeason, episodes };
    });
  }

  async getSeasonDetails(
    mediaItemId: string,
    seasonNumber: number,
    userId: string,
    locale?: string,
  ): Promise<TvSeasonDetailResponse | null> {
    const synced = await this.ensureSeasonSynced(mediaItemId, seasonNumber, locale);
    if (!synced) {
      return null;
    }

    const episodeIds = synced.episodes.map((ep) => ep.id);
    const { stats, progressByEpisodeId, seasonIgnored, directlyIgnoredIds } = await withUserContext(
      this.db,
      userId,
      async (tx) => {
        const [rows, progressRows, ignoreRows] = await Promise.all([
          tx
            .select({
              tvEpisodeId: mediaActivity.tvEpisodeId,
              watchCount: sql<number>`count(*)::int`,
              lastWatchedAt: max(mediaActivity.watchedAt),
            })
            .from(mediaActivity)
            .innerJoin(tvEpisodes, eq(mediaActivity.tvEpisodeId, tvEpisodes.id))
            .where(
              and(
                eq(mediaActivity.userId, userId),
                eq(mediaActivity.mediaItemId, mediaItemId),
                eq(tvEpisodes.seasonNumber, seasonNumber),
              ),
            )
            .groupBy(mediaActivity.tvEpisodeId),
          episodeIds.length > 0
            ? tx
                .select()
                .from(userPlaybackProgress)
                .where(
                  and(
                    eq(userPlaybackProgress.userId, userId),
                    eq(userPlaybackProgress.mediaItemId, mediaItemId),
                    inArray(userPlaybackProgress.tvEpisodeId, episodeIds),
                  ),
                )
            : Promise.resolve([]),
          tx
            .select({
              tvEpisodeId: userTvIgnores.tvEpisodeId,
            })
            .from(userTvIgnores)
            .where(
              and(
                eq(userTvIgnores.userId, userId),
                eq(userTvIgnores.mediaItemId, mediaItemId),
                eq(userTvIgnores.seasonNumber, seasonNumber),
              ),
            ),
        ]);

        const statsMap = new Map<string, { watchCount: number; lastWatchedAt: string | null }>();
        for (const r of rows) {
          if (r.tvEpisodeId) {
            statsMap.set(r.tvEpisodeId, {
              watchCount: Number(r.watchCount),
              lastWatchedAt: r.lastWatchedAt ? r.lastWatchedAt.toISOString() : null,
            });
          }
        }

        const progressMap = new Map<
          string,
          {
            positionSeconds: number;
            durationSeconds: number | null;
            progressPercent: number;
            updatedAt: string;
          }
        >();
        for (const p of progressRows) {
          if (!p.tvEpisodeId) continue;
          const existing = progressMap.get(p.tvEpisodeId);
          if (!existing || p.updatedAt.toISOString() > existing.updatedAt) {
            progressMap.set(p.tvEpisodeId, {
              positionSeconds: p.positionSeconds,
              durationSeconds: p.durationSeconds ?? null,
              progressPercent: p.progressPercent,
              updatedAt: p.updatedAt.toISOString(),
            });
          }
        }

        let isSeasonIgnored = false;
        const ignoredIds = new Set<string>();
        for (const r of ignoreRows) {
          if (r.tvEpisodeId === null) {
            isSeasonIgnored = true;
          } else {
            ignoredIds.add(r.tvEpisodeId);
          }
        }

        return {
          stats: statsMap,
          progressByEpisodeId: progressMap,
          seasonIgnored: isSeasonIgnored,
          directlyIgnoredIds: ignoredIds,
        };
      },
    );

    let watchedInSeason = 0;
    const episodeDtos = synced.episodes.map((ep) => {
      const st = stats.get(ep.id);
      const countVal = st?.watchCount ?? 0;
      if (countVal > 0) {
        watchedInSeason += 1;
      }
      return {
        id: ep.id,
        seasonId: ep.seasonId,
        seasonNumber: ep.seasonNumber,
        episodeNumber: ep.episodeNumber,
        name: ep.name,
        overview: ep.overview,
        airDate: ep.airDate,
        runtimeMinutes: ep.runtimeMinutes,
        stillUrl: ep.stillUrl,
        watchCount: countVal,
        lastWatchedAt: st?.lastWatchedAt ?? null,
        playbackProgress: progressByEpisodeId.get(ep.id) ?? null,
        ignored: seasonIgnored || directlyIgnoredIds.has(ep.id),
      };
    });

    return {
      mediaItemId,
      season: {
        id: synced.season.id,
        seasonNumber: synced.season.seasonNumber,
        name: synced.season.name,
        overview: synced.season.overview,
        airDate: synced.season.airDate,
        posterUrl: synced.season.posterUrl,
        episodeCount: synced.season.episodeCount,
        synced: Boolean(synced.season.syncedAt),
        watchedEpisodes: watchedInSeason,
        ignored: seasonIgnored,
        ignoredEpisodes: seasonIgnored ? synced.episodes.length : directlyIgnoredIds.size,
      },
      episodes: episodeDtos,
      attribution: TMDB_ATTRIBUTION_TEXT,
    };
  }

  async markSeasonWatched(
    mediaItemId: string,
    seasonNumber: number,
    userId: string,
    input: MarkSeasonWatchedInput,
  ): Promise<TvSeasonDetailResponse | null> {
    const synced = await this.ensureSeasonSynced(mediaItemId, seasonNumber);
    if (!synced) {
      return null;
    }

    await withUserContext(this.db, userId, async (tx) => {
      const [existingRows, ignoreRows] = await Promise.all([
        tx
          .select({
            tvEpisodeId: mediaActivity.tvEpisodeId,
            watchCount: sql<number>`count(*)::int`,
          })
          .from(mediaActivity)
          .innerJoin(tvEpisodes, eq(mediaActivity.tvEpisodeId, tvEpisodes.id))
          .where(
            and(
              eq(mediaActivity.userId, userId),
              eq(mediaActivity.mediaItemId, mediaItemId),
              eq(tvEpisodes.seasonNumber, seasonNumber),
            ),
          )
          .groupBy(mediaActivity.tvEpisodeId),
        tx
          .select({ tvEpisodeId: userTvIgnores.tvEpisodeId })
          .from(userTvIgnores)
          .where(
            and(
              eq(userTvIgnores.userId, userId),
              eq(userTvIgnores.mediaItemId, mediaItemId),
              eq(userTvIgnores.seasonNumber, seasonNumber),
            ),
          ),
      ]);

      let seasonIgnored = false;
      const ignoredEpisodeIds = new Set<string>();
      for (const r of ignoreRows) {
        if (r.tvEpisodeId === null) {
          seasonIgnored = true;
        } else {
          ignoredEpisodeIds.add(r.tvEpisodeId);
        }
      }

      if (seasonIgnored) {
        return;
      }

      const watchedCountMap = new Map<string, number>();
      for (const r of existingRows) {
        if (r.tvEpisodeId) {
          watchedCountMap.set(r.tvEpisodeId, Number(r.watchCount));
        }
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const isUnknownDate = input.dateUnknown === true || input.watchedAt === null;
      const watchedAtDate = isUnknownDate || !input.watchedAt ? null : new Date(input.watchedAt);
      const watchedTimeKnown = isUnknownDate ? false : (input.watchedTimeKnown ?? true);
      const newlyLoggedEpisodeIds: string[] = [];
      for (const ep of synced.episodes) {
        if (ignoredEpisodeIds.has(ep.id)) continue;
        if (isDateInFuture(ep.airDate, todayIso)) continue;
        const priorCount = watchedCountMap.get(ep.id) ?? 0;
        if (priorCount === 0 || input.forceRewatch) {
          await tx.insert(mediaActivity).values({
            userId,
            mediaItemId,
            tvEpisodeId: ep.id,
            watchedAt: watchedAtDate,
            watchedTimeKnown,
            isRewatch: priorCount > 0,
            notes: input.notes ?? null,
          });
          newlyLoggedEpisodeIds.push(ep.id);
        }
      }

      if (newlyLoggedEpisodeIds.length > 0) {
        await tx
          .delete(userPlaybackProgress)
          .where(
            and(
              eq(userPlaybackProgress.userId, userId),
              eq(userPlaybackProgress.mediaItemId, mediaItemId),
              inArray(userPlaybackProgress.tvEpisodeId, newlyLoggedEpisodeIds),
            ),
          );
      }

      await syncTvLibraryStatusAfterWatch(tx, userId, mediaItemId);
    });

    return this.getSeasonDetails(mediaItemId, seasonNumber, userId);
  }

  async markSeriesWatched(
    mediaItemId: string,
    userId: string,
    input: MarkSeasonWatchedInput,
    locale?: string,
  ): Promise<TvShowDetailResponse | null> {
    const regularSeasons = await this.db
      .select({ seasonNumber: tvSeasons.seasonNumber })
      .from(tvSeasons)
      .where(and(eq(tvSeasons.mediaItemId, mediaItemId), gte(tvSeasons.seasonNumber, 1)))
      .orderBy(asc(tvSeasons.seasonNumber));

    if (regularSeasons.length === 0) {
      return this.getLocalTvShowDetails(mediaItemId, userId, locale);
    }

    const ignoredSeasons = await withUserContext(this.db, userId, async (tx) => {
      const rows = await tx
        .select({ seasonNumber: userTvIgnores.seasonNumber })
        .from(userTvIgnores)
        .where(
          and(
            eq(userTvIgnores.userId, userId),
            eq(userTvIgnores.mediaItemId, mediaItemId),
            isNull(userTvIgnores.tvEpisodeId),
          ),
        );
      return new Set(rows.map((r) => r.seasonNumber));
    });

    for (const season of regularSeasons) {
      if (ignoredSeasons.has(season.seasonNumber)) continue;
      await this.markSeasonWatched(mediaItemId, season.seasonNumber, userId, input);
    }

    return this.getLocalTvShowDetails(mediaItemId, userId, locale);
  }

  async setSeasonIgnored(
    mediaItemId: string,
    seasonNumber: number,
    userId: string,
    ignored: boolean,
    locale?: string,
  ): Promise<TvSeasonDetailResponse | null> {
    const seasonRows = await this.db
      .select({ id: tvSeasons.id })
      .from(tvSeasons)
      .where(and(eq(tvSeasons.mediaItemId, mediaItemId), eq(tvSeasons.seasonNumber, seasonNumber)))
      .limit(1);

    if (!seasonRows[0]) {
      return null;
    }

    await withUserContext(this.db, userId, async (tx) => {
      if (ignored) {
        const existing = await tx
          .select({ id: userTvIgnores.id })
          .from(userTvIgnores)
          .where(
            and(
              eq(userTvIgnores.userId, userId),
              eq(userTvIgnores.mediaItemId, mediaItemId),
              eq(userTvIgnores.seasonNumber, seasonNumber),
              isNull(userTvIgnores.tvEpisodeId),
            ),
          )
          .limit(1);
        if (!existing[0]) {
          await tx.insert(userTvIgnores).values({
            userId,
            mediaItemId,
            seasonNumber,
            tvEpisodeId: null,
          });
        }
      } else {
        await tx
          .delete(userTvIgnores)
          .where(
            and(
              eq(userTvIgnores.userId, userId),
              eq(userTvIgnores.mediaItemId, mediaItemId),
              eq(userTvIgnores.seasonNumber, seasonNumber),
              isNull(userTvIgnores.tvEpisodeId),
            ),
          );
      }
      await syncTvLibraryStatusAfterWatch(tx, userId, mediaItemId, {
        createIfMissing: false,
        preserveDropped: true,
      });
    });

    return this.getSeasonDetails(mediaItemId, seasonNumber, userId, locale);
  }

  async setEpisodeIgnored(
    mediaItemId: string,
    episodeId: string,
    userId: string,
    ignored: boolean,
  ): Promise<TvEpisodeIgnoreResponse | null> {
    const epRows = await this.db
      .select({ id: tvEpisodes.id, seasonNumber: tvEpisodes.seasonNumber })
      .from(tvEpisodes)
      .where(and(eq(tvEpisodes.id, episodeId), eq(tvEpisodes.mediaItemId, mediaItemId)))
      .limit(1);

    const ep = epRows[0];
    if (!ep) {
      return null;
    }

    await withUserContext(this.db, userId, async (tx) => {
      if (ignored) {
        const existing = await tx
          .select({ id: userTvIgnores.id })
          .from(userTvIgnores)
          .where(and(eq(userTvIgnores.userId, userId), eq(userTvIgnores.tvEpisodeId, episodeId)))
          .limit(1);
        if (!existing[0]) {
          await tx.insert(userTvIgnores).values({
            userId,
            mediaItemId,
            seasonNumber: ep.seasonNumber,
            tvEpisodeId: episodeId,
          });
        }
      } else {
        await tx
          .delete(userTvIgnores)
          .where(and(eq(userTvIgnores.userId, userId), eq(userTvIgnores.tvEpisodeId, episodeId)));
      }
      await syncTvLibraryStatusAfterWatch(tx, userId, mediaItemId, {
        createIfMissing: false,
        preserveDropped: true,
      });
    });

    return {
      mediaItemId,
      episodeId,
      seasonNumber: ep.seasonNumber,
      ignored,
    };
  }
}
